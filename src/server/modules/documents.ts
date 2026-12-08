import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type DocumentCategory, type ScanStatus } from "@/generated/prisma/client";
import { shouldQueueAi } from "@/server/modules/document-ai";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { AuthorizationError, type TenantContext } from "@/server/auth/session";
import { getStorage, signDownloadToken, SIGNED_URL_TTL_SECONDS } from "@/server/providers/storage";
import { getScanner, type ScanResult } from "@/server/providers/scanning";
import { assertCanWrite, driverScope, NotFoundError, subjectScope, vehicleScope } from "@/server/modules/scope";
import { syncTasksQuietly } from "@/server/compliance/engine";
import { MAX_UPLOAD_BYTES, safeFileName, sniffFileType } from "@/lib/file-types";
import { parseIsoDate } from "@/lib/compliance/dates";
import { logger } from "@/lib/logger";
import { getSetting } from "@/server/settings";

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

const CATEGORIES = ["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "VEHICLE_REGISTRATION", "INSURANCE", "INSPECTION_REPORT", "MAINTENANCE_RECORD", "OPERATING_AUTHORITY", "TAX_REGISTRATION", "SAFETY_AUDIT", "TRAINING_CERTIFICATE", "GENERAL"] as const;

export const documentMetaSchema = z.object({
  title: z.string().trim().min(1, "Add a title").max(160),
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(1000).optional().transform((v) => v || null),
  expiresOn: z.string().trim().optional().transform((v, c) => {
    if (!v) return null;
    const d = parseIsoDate(v);
    if (!d) {
      c.addIssue({ code: "custom", message: "Use a valid date" });
      return z.NEVER;
    }
    return d;
  }),
  driverId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  vehicleId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  dqItemKey: z.string().regex(/^[a-z0-9_]{2,40}$/).optional().or(z.literal("")).transform((v) => v || null),
});
export type DocumentMetaInput = z.input<typeof documentMetaSchema>;

function docScope(ctx: TenantContext): Prisma.DocumentWhereInput {
  return { ...subjectScope(ctx, "documents:read"), deletedAt: null };
}

export interface DocumentFilters { q?: string; category?: string; driverId?: string; vehicleId?: string; expiring?: "30" | "60" | "expired"; status?: "attention" }

export async function listDocuments(ctx: TenantContext, f: DocumentFilters = {}) {
  const where: Prisma.DocumentWhereInput = { AND: [docScope(ctx)] };
  const and = where.AND as Prisma.DocumentWhereInput[];
  if (f.q) and.push({ OR: [{ title: { contains: f.q, mode: "insensitive" } }, { description: { contains: f.q, mode: "insensitive" } }, { currentVersion: { fileName: { contains: f.q, mode: "insensitive" } } }] });
  if (f.category && (CATEGORIES as readonly string[]).includes(f.category)) and.push({ category: f.category as DocumentCategory });
  if (f.driverId) and.push({ driverId: f.driverId });
  if (f.vehicleId) and.push({ vehicleId: f.vehicleId });
  const today = new Date(new Date().toISOString().slice(0, 10));
  if (f.expiring === "expired") and.push({ expiresOn: { lt: today } });
  else if (f.expiring) and.push({ expiresOn: { gte: today, lte: new Date(today.getTime() + Number(f.expiring) * 86_400_000) } });
  if (f.status === "attention") and.push({ status: { in: ["PENDING_SCAN", "QUARANTINED"] } });
  return db.document.findMany({
    where,
    include: {
      currentVersion: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
      driver: { select: { id: true, firstName: true, lastName: true } },
      vehicle: { select: { id: true, unitNumber: true, type: true } },
      _count: { select: { versions: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 200,
  });
}

export async function getDocument(ctx: TenantContext, id: string) {
  const doc = await db.document.findFirst({
    where: { AND: [docScope(ctx), { id }] },
    include: {
      versions: { orderBy: { versionNumber: "desc" }, include: { uploadedBy: { select: { name: true } } } },
      driver: { select: { id: true, firstName: true, lastName: true } },
      vehicle: { select: { id: true, unitNumber: true, type: true } },
      taskLinks: { include: { task: { select: { id: true, title: true, status: true } } } },
    },
  });
  if (!doc) throw new NotFoundError("Document");
  return doc;
}

export interface UploadInput {
  bytes: Buffer;
  fileName: string;
  meta: DocumentMetaInput;
  /** Upload a new version of an existing document. */
  documentId?: string | null;
  /** Attach as evidence to a task. */
  taskId?: string | null;
}

const SYNC_DRIVER: Partial<Record<DocumentCategory, "licenseExpiresOn" | "medicalCertExpiresOn">> = { CDL: "licenseExpiresOn", MEDICAL_CERTIFICATE: "medicalCertExpiresOn" };
const SYNC_VEHICLE: Partial<Record<DocumentCategory, "registrationExpiresOn" | "inspectionExpiresOn" | "insuranceExpiresOn">> = { VEHICLE_REGISTRATION: "registrationExpiresOn", INSPECTION_REPORT: "inspectionExpiresOn", INSURANCE: "insuranceExpiresOn" };

function scanToStatus(r: ScanResult): ScanStatus {
  return r.status === "CLEAN" ? "CLEAN" : r.status === "INFECTED" ? "INFECTED" : r.status === "FAILED" ? "FAILED" : "PENDING";
}

export async function uploadDocument(ctx: TenantContext, input: UploadInput) {
  await assertCanWrite(ctx, "documents:write", "feature.documents");
  const meta = documentMetaSchema.parse(input.meta);
  if (input.bytes.length === 0) throw new UploadError("The file is empty.");
  if (input.bytes.length > MAX_UPLOAD_BYTES) throw new UploadError("Files can be up to 25 MB.");
  const type = sniffFileType(input.bytes);
  if (!type) throw new UploadError("Upload a PDF or a photo (JPEG, PNG, WebP or HEIC).");

  // A driver user can only file documents for themselves.
  if (!ctx.permissions.has("documents:read")) {
    if (!ctx.driverId) throw new AuthorizationError();
    meta.driverId = ctx.driverId;
    meta.vehicleId = null;
  }
  if (meta.driverId && !(await db.driver.findFirst({ where: { ...driverScope(ctx), id: meta.driverId }, select: { id: true } }))) throw new NotFoundError("Driver");
  if (meta.vehicleId && !(await db.vehicle.findFirst({ where: { ...vehicleScope(ctx), id: meta.vehicleId }, select: { id: true } }))) throw new NotFoundError("Vehicle");
  if (meta.dqItemKey) {
    await assertCanWrite(ctx, "documents:write", "feature.dq_files");
    const items = await getSetting("dq.checklist");
    if (!meta.driverId || !items.some((i) => i.key === meta.dqItemKey)) throw new UploadError("Choose a driver and a qualification file item.");
  }
  const existing = input.documentId ? await getDocument(ctx, input.documentId) : null;
  const task = input.taskId ? await db.complianceTask.findFirst({ where: { AND: [subjectScope(ctx, "tasks:read"), { id: input.taskId }] }, select: { id: true } }) : null;
  if (input.taskId && !task) throw new NotFoundError("Task");

  const aiQueued = await shouldQueueAi(ctx.organizationId).catch(() => false);
  const docId = existing?.id ?? randomUUID();
  const versionNumber = existing ? Math.max(0, ...existing.versions.map((v) => v.versionNumber)) + 1 : 1;
  const key = `org/${ctx.organizationId}/doc/${docId}/v${versionNumber}-${randomBytes(8).toString("hex")}.${type.ext}`;
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  const storage = getStorage();
  await storage.put(key, input.bytes, type.mime);

  let scan: ScanResult;
  try {
    scan = await getScanner().scan({ key, body: input.bytes });
  } catch (err) {
    logger.error("documents.scan_error", { err: String(err) });
    scan = { status: "FAILED", detail: "scanner unavailable" };
  }
  const scanStatus = scanToStatus(scan);
  if (scanStatus === "INFECTED") await storage.delete(key).catch(() => undefined);
  const fileName = safeFileName(input.fileName, type.ext);

  const result = await db.$transaction(async (tx) => {
    const versionId = randomUUID();
    if (!existing) {
      await tx.document.create({
        data: {
          id: docId, organizationId: ctx.organizationId, title: meta.title, category: meta.category, description: meta.description, expiresOn: meta.expiresOn,
          driverId: meta.driverId, vehicleId: meta.vehicleId, dqItemKey: meta.dqItemKey, uploadedById: ctx.userId,
          aiStatus: aiQueued ? "PENDING" : null,
          status: scanStatus === "CLEAN" ? "ACTIVE" : scanStatus === "INFECTED" ? "QUARANTINED" : "PENDING_SCAN",
        },
      });
    }
    await tx.documentVersion.create({
      data: { id: versionId, organizationId: ctx.organizationId, documentId: docId, versionNumber, storageKey: key, fileName, mimeType: type.mime, sizeBytes: input.bytes.length, sha256, scanStatus, scannedAt: scanStatus === "PENDING" ? null : new Date(), scanner: safeScannerName(), scanDetail: scan.detail?.slice(0, 300) ?? null, uploadedById: ctx.userId },
    });
    if (scanStatus === "CLEAN") {
      await tx.document.update({
        where: { id: docId },
        data: { currentVersionId: versionId, status: "ACTIVE", ...(existing && aiQueued ? { aiStatus: "PENDING", extractedData: Prisma.DbNull, extractionConfirmedAt: null } : {}), ...(existing ? { expiresOn: meta.expiresOn ?? existing.expiresOn, title: meta.title, description: meta.description ?? existing.description } : {}) },
      });
    }
    if (task) await tx.taskDocument.upsert({ where: { taskId_documentId: { taskId: task.id, documentId: docId } }, update: {}, create: { taskId: task.id, documentId: docId } });
    if (task) await tx.taskActivity.create({ data: { taskId: task.id, actorId: ctx.userId, action: "evidence_added", metadata: { documentId: docId } } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: existing ? "document.version_upload" : "document.upload", targetType: "document", targetId: docId, metadata: { versionNumber, sizeBytes: input.bytes.length, mime: type.mime, scan: scanStatus } }, tx);
    if (scanStatus === "INFECTED") await writeAuditLog({ organizationId: ctx.organizationId, action: "document.quarantined", targetType: "document_version", targetId: versionId, metadata: { detail: scan.detail ?? null } }, tx);
    // Keep tracked dates in step with the newest document.
    const exp = meta.expiresOn;
    if (exp && scanStatus !== "INFECTED") {
      const df = SYNC_DRIVER[meta.category];
      if (meta.driverId && df) {
        const d = await tx.driver.findUniqueOrThrow({ where: { id: meta.driverId } });
        if (!d[df] || exp > d[df]!) await tx.driver.update({ where: { id: d.id }, data: { [df]: exp } });
      }
      const vf = SYNC_VEHICLE[meta.category];
      if (meta.vehicleId && vf) {
        const v = await tx.vehicle.findUniqueOrThrow({ where: { id: meta.vehicleId } });
        if (!v[vf] || exp > v[vf]!) await tx.vehicle.update({ where: { id: v.id }, data: { [vf]: exp } });
      }
    }
    return { documentId: docId, versionId, scanStatus };
  });
  await syncTasksQuietly(ctx.organizationId);
  return result;
}

function safeScannerName() {
  try {
    return getScanner().name;
  } catch {
    return null;
  }
}

export async function updateDocumentMeta(ctx: TenantContext, id: string, input: DocumentMetaInput) {
  await assertCanWrite(ctx, "documents:write", "feature.documents");
  const doc = await getDocument(ctx, id);
  const meta = documentMetaSchema.parse(input);
  if (!ctx.permissions.has("documents:read")) {
    meta.driverId = ctx.driverId;
    meta.vehicleId = null;
  }
  if (meta.driverId && !(await db.driver.findFirst({ where: { ...driverScope(ctx), id: meta.driverId }, select: { id: true } }))) throw new NotFoundError("Driver");
  if (meta.vehicleId && !(await db.vehicle.findFirst({ where: { ...vehicleScope(ctx), id: meta.vehicleId }, select: { id: true } }))) throw new NotFoundError("Vehicle");
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: doc.id }, data: meta });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "document.update", targetType: "document", targetId: doc.id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

/** Soft delete: hidden from the vault, files kept for the retention period. */
export async function deleteDocument(ctx: TenantContext, id: string) {
  await assertCanWrite(ctx, "documents:write", "feature.documents");
  const doc = await getDocument(ctx, id);
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: doc.id }, data: { status: "DELETED", deletedAt: new Date() } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "document.delete", targetType: "document", targetId: doc.id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

export class NotDownloadableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotDownloadableError";
  }
}

/**
 * Authorizes a download and returns a short-lived URL: an S3 presigned URL, or (local storage) a
 * signed token URL for the app's file route. Reading is allowed in read-only accounts (retention).
 */
export async function createDownloadUrl(ctx: TenantContext, documentId: string, opts: { versionId?: string | null; inline?: boolean } = {}) {
  const doc = await getDocument(ctx, documentId);
  const version = opts.versionId ? doc.versions.find((v) => v.id === opts.versionId) : doc.versions.find((v) => v.id === doc.currentVersionId) ?? doc.versions[0]; // newest, to explain a pending/blocked scan
  if (!version) throw new NotFoundError("File");
  if (version.scanStatus !== "CLEAN") {
    throw new NotDownloadableError(version.scanStatus === "INFECTED" ? "This file was quarantined by the malware scan and can't be downloaded." : "This file is still being scanned for malware. Try again in a minute.");
  }
  const inline = Boolean(opts.inline) && (version.mimeType === "application/pdf" || version.mimeType.startsWith("image/")) && version.mimeType !== "image/heic";
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: inline ? "document.preview" : "document.download", targetType: "document_version", targetId: version.id });
  const url = await getStorage().signedDownloadUrl(version.storageKey, { fileName: version.fileName, contentType: version.mimeType, inline, expiresInSeconds: SIGNED_URL_TTL_SECONDS });
  return url ?? `/api/files/${signDownloadToken(version.id, inline)}`;
}

/** Background job: collects results from asynchronous scanners and retries failed scans. */
export async function processPendingScans(limit = 100) {
  const scanner = getScanner();
  const pending = await db.documentVersion.findMany({
    where: { scanStatus: { in: ["PENDING", "FAILED"] }, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let done = 0;
  for (const v of pending) {
    let r: ScanResult;
    try {
      r = scanner.poll ? await scanner.poll(v.storageKey) : await scanner.scan({ key: v.storageKey, body: await getStorage().get(v.storageKey) });
    } catch (err) {
      r = { status: "FAILED", detail: String(err).slice(0, 200) };
    }
    const status = scanToStatus(r);
    if (status === "PENDING" || (status === "FAILED" && v.scanStatus === "FAILED")) continue;
    if (status === "INFECTED") await getStorage().delete(v.storageKey).catch(() => undefined);
    await db.$transaction(async (tx) => {
      await tx.documentVersion.update({ where: { id: v.id }, data: { scanStatus: status, scannedAt: new Date(), scanDetail: r.detail?.slice(0, 300) ?? null, scanner: scanner.name } });
      const doc = await tx.document.findUniqueOrThrow({ where: { id: v.documentId } });
      if (status === "CLEAN") {
        const current = doc.currentVersionId ? await tx.documentVersion.findUnique({ where: { id: doc.currentVersionId } }) : null;
        if (!current || current.versionNumber < v.versionNumber) await tx.document.update({ where: { id: doc.id }, data: { currentVersionId: v.id, status: doc.status === "DELETED" ? "DELETED" : "ACTIVE" } });
      } else if (status === "INFECTED") {
        if (!doc.currentVersionId) await tx.document.update({ where: { id: doc.id }, data: { status: "QUARANTINED" } });
        await writeAuditLog({ organizationId: doc.organizationId, action: "document.quarantined", targetType: "document_version", targetId: v.id, metadata: { detail: r.detail ?? null } }, tx);
      }
    });
    done++;
  }
  return { checked: pending.length, updated: done };
}

/** Driver qualification file status for one driver: each checklist item with its newest document. */
export async function getDqFile(ctx: TenantContext, driverId: string) {
  const driver = await db.driver.findFirst({ where: { ...driverScope(ctx), id: driverId }, select: { id: true } });
  if (!driver) throw new NotFoundError("Driver");
  const [items, docs] = await Promise.all([
    getSetting("dq.checklist"),
    db.document.findMany({ where: { organizationId: ctx.organizationId, driverId, dqItemKey: { not: null }, deletedAt: null }, orderBy: { createdAt: "desc" }, include: { currentVersion: { select: { fileName: true } } } }),
  ]);
  const today = new Date(new Date().toISOString().slice(0, 10));
  return items.map((item) => {
    const doc = docs.find((d) => d.dqItemKey === item.key) ?? null;
    const state = !doc ? "missing" : doc.status !== "ACTIVE" ? "processing" : item.tracksExpiration && doc.expiresOn && doc.expiresOn < today ? "expired" : "on_file";
    return { ...item, doc, state: state as "missing" | "processing" | "expired" | "on_file" };
  });
}
