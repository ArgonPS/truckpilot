import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, type TenantContext } from "@/server/auth/session";
import { assertEntitlement } from "@/server/modules/billing";
import { uploadDocument } from "@/server/modules/documents";
import { lookupCarrier } from "@/server/modules/carriers";
import { assertCanWrite, driverScope, NotFoundError, vehicleScope } from "@/server/modules/scope";
import { getSetting } from "@/server/settings";
import { getStorage } from "@/server/providers/storage";
import { getScanner } from "@/server/providers/scanning";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";
import { sniffFileType } from "@/lib/file-types";
import { parseIsoDate } from "@/lib/compliance/dates";
import {
  CLEARINGHOUSE_URL, CRASH_DATASET, INBOUND_LIMITS, INSPECTION_DATASET, ONBOARDING_STEPS,
  contentHash, decideInbound, diffMonitor, localPartFromSlug, mapCrash, mapInspection,
  nextClearinghouseDue, reportText, storedZip, textPdf, type MonitorSnapshot,
} from "@/lib/single-plan-ops";
import type { CarrierRecord } from "@/server/providers/fmcsa";

export { CLEARINGHOUSE_URL, ONBOARDING_STEPS };

const INTAKE_DOMAIN = process.env.INBOUND_EMAIL_DOMAIN ?? "truckpilotpro.com";

export async function ensureIntakeAddress(ctx: TenantContext) {
  assertPermission(ctx, "documents:read");
  await assertEntitlement(ctx.organizationId, "feature.document_intake");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { intakeLocalPart: true, slug: true } });
  let part = org.intakeLocalPart;
  if (!part) {
    part = `${localPartFromSlug(org.slug)}${randomBytes(3).toString("hex")}`;
    await db.organization.update({ where: { id: ctx.organizationId }, data: { intakeLocalPart: part } });
  }
  return `documents+${part}@${INTAKE_DOMAIN}`;
}

export async function listUnfiled(ctx: TenantContext) {
  assertPermission(ctx, "documents:read");
  await assertEntitlement(ctx.organizationId, "feature.document_intake");
  return db.unfiledDocument.findMany({
    where: { organizationId: ctx.organizationId, status: "UNFILED", scanStatus: "CLEAN" },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { message: { select: { fromEmail: true, subject: true, receivedAt: true } } },
  });
}

async function allowedSenders(organizationId: string) {
  const members = await db.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE" },
    select: { inviteEmail: true, user: { select: { email: true } } },
  });
  return new Set(members.flatMap((m) => [m.user?.email, m.inviteEmail].filter((e): e is string => Boolean(e)).map((e) => e.toLowerCase())));
}

export interface InboundAttachment { filename: string; contentBase64: string }

export async function receiveInboundEmail(input: { to: string; from: string; messageId: string; subject?: string | null; attachments: InboundAttachment[] }) {
  const local = input.to.toLowerCase().match(/documents\+([a-z0-9]+)@/)?.[1];
  if (!local) return { status: "ignored" as const, reason: "address" };
  const org = await db.organization.findUnique({ where: { intakeLocalPart: local }, select: { id: true } });
  if (!org) return { status: "ignored" as const, reason: "unknown_company" };
  const senders = await allowedSenders(org.id);
  const from = input.from.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/)?.[0] ?? "";
  const oversized = input.attachments.some((a) => Buffer.from(a.contentBase64, "base64").length > INBOUND_LIMITS.maxBytes);
  const decision = decideInbound({
    senderAllowed: senders.has(from),
    attachmentCount: input.attachments.length,
    oversized,
    duplicateMessage: false,
  });
  try {
    await db.inboundMessage.create({
      data: {
        organizationId: org.id, providerMessageId: input.messageId.slice(0, 200), fromEmail: from || input.from.slice(0, 200),
        subject: input.subject?.slice(0, 200) ?? null,
        status: decision.accept ? "RECEIVED" : "REJECTED",
        rejectionReason: decision.reason ?? null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { status: "duplicate" as const };
    throw err;
  }
  if (!decision.accept) return { status: "rejected" as const, reason: decision.reason };
  const message = await db.inboundMessage.findUniqueOrThrow({ where: { providerMessageId: input.messageId.slice(0, 200) } });
  let stored = 0;
  for (const attachment of input.attachments) {
    const bytes = Buffer.from(attachment.contentBase64, "base64");
    const type = sniffFileType(bytes);
    if (!type) continue;
    const sha = createHash("sha256").update(bytes).digest("hex");
    const existing = await db.unfiledDocument.findUnique({ where: { organizationId_sha256: { organizationId: org.id, sha256: sha } } });
    if (existing) continue;
    const key = `org/${org.id}/intake/${randomUUID()}.${type.ext}`;
    await getStorage().put(key, bytes, type.mime);
    let scanStatus = "FAILED";
    try {
      const scan = await getScanner().scan({ key, body: bytes });
      scanStatus = scan.status === "CLEAN" ? "CLEAN" : scan.status === "INFECTED" ? "INFECTED" : "PENDING";
    } catch (err) {
      logger.warn("intake.scan_failed", { err: String(err) });
    }
    if (scanStatus === "INFECTED") await getStorage().delete(key).catch(() => undefined);
    try {
      await db.unfiledDocument.create({
        data: {
          organizationId: org.id, inboundMessageId: message.id, fileName: attachment.filename.slice(0, 180), mimeType: type.mime,
          sizeBytes: bytes.length, storageKey: scanStatus === "INFECTED" ? "" : key, sha256: sha, scanStatus,
          status: scanStatus === "CLEAN" ? "UNFILED" : "REJECTED",
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
    if (scanStatus === "CLEAN") stored++;
  }
  await db.inboundMessage.update({ where: { id: message.id }, data: { status: stored ? "RECEIVED" : "REJECTED", rejectionReason: stored ? null : "no_accepted_files" } });
  if (stored) await notifyOrg(org.id, "unfiled_documents", "Documents are waiting to be filed", `${stored} forwarded document${stored === 1 ? "" : "s"} arrived.`, "/app/documents/inbox", `intake:${message.id}`);
  return { status: "received" as const, stored };
}

const fileSchema = z.object({
  unfiledId: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  category: z.enum(["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "VEHICLE_REGISTRATION", "INSURANCE", "INSPECTION_REPORT", "MAINTENANCE_RECORD", "OPERATING_AUTHORITY", "TAX_REGISTRATION", "SAFETY_AUDIT", "TRAINING_CERTIFICATE", "GENERAL"]),
  expiresOn: z.string().optional(),
  driverId: z.string().uuid().optional().or(z.literal("")),
  vehicleId: z.string().uuid().optional().or(z.literal("")),
});

export async function fileUnfiledDocument(ctx: TenantContext, input: unknown) {
  await assertCanWrite(ctx, "documents:write", "feature.document_intake");
  const parsed = fileSchema.parse(input);
  const row = await db.unfiledDocument.findFirst({ where: { id: parsed.unfiledId, organizationId: ctx.organizationId, status: "UNFILED", scanStatus: "CLEAN" } });
  if (!row) throw new NotFoundError("Document");
  const bytes = await getStorage().get(row.storageKey);
  const uploaded = await uploadDocument(ctx, {
    bytes, fileName: row.fileName,
    meta: { title: parsed.title, category: parsed.category, expiresOn: parsed.expiresOn, driverId: parsed.driverId || "", vehicleId: parsed.vehicleId || "" },
  });
  await db.unfiledDocument.update({ where: { id: row.id }, data: { status: "FILED", documentId: uploaded.documentId } });
  if (row.storageKey) await getStorage().delete(row.storageKey).catch(() => undefined);
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "document.intake_filed", targetType: "document", targetId: uploaded.documentId });
  return uploaded.documentId;
}

function snapshotOf(rec: CarrierRecord): MonitorSnapshot {
  return {
    registrationStatus: rec.registrationStatus,
    operatingAuthorityStatus: rec.operatingAuthorityStatus,
    mcs150Date: rec.mcs150Date,
    legalName: rec.legalName,
    dbaName: rec.dbaName,
    powerUnits: rec.powerUnits,
    drivers: rec.drivers,
    safetyRating: rec.safetyRating,
    insuranceBipd: rec.insurance?.bipdOnFile ?? null,
  };
}

export async function monitorOrganization(organizationId: string) {
  const org = await db.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, usdotNumber: true, deletedAt: true } });
  if (!org || org.deletedAt || !org.usdotNumber) return { status: "skipped" as const };
  const entitled = await db.subscription.findFirst({
    where: { organizationId, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] }, plan: { entitlements: { some: { key: "feature.public_record", enabled: true } } } },
    select: { id: true },
  });
  if (!entitled) return { status: "skipped" as const };
  const schedule = await getSetting("operations.schedule");
  const checked = await db.carrierMonitorEvent.findFirst({ where: { organizationId, field: "_checked" }, orderBy: { createdAt: "desc" } });
  if (checked && Date.now() - checked.createdAt.getTime() < schedule.monitorIntervalHours * 3_600_000) return { status: "skipped" as const };
  const result = await lookupCarrier(org.usdotNumber, { bypassCache: true });
  if (result.status !== "found") return { status: result.status, reason: result.status === "unavailable" ? result.reason : undefined };
  await db.carrierMonitorEvent.create({ data: { organizationId, field: "_checked", label: "Checked", source: result.source, retrievedAt: new Date(result.retrievedAt) } });
  const next = snapshotOf(result.record);
  const baseline = await db.carrierMonitorEvent.findFirst({ where: { organizationId, field: "_baseline" }, orderBy: { createdAt: "desc" } });
  if (!baseline?.currentValue) {
    await db.carrierMonitorEvent.create({
      data: { organizationId, field: "_baseline", label: "Baseline", previousValue: null, currentValue: JSON.stringify(next), source: result.source, retrievedAt: new Date(result.retrievedAt) },
    });
    return { status: "baseline" as const };
  }
  const changes = diffMonitor(JSON.parse(baseline.currentValue) as MonitorSnapshot, next);
  if (!changes.length) return { status: "unchanged" as const };
  for (const change of changes) {
    await db.carrierMonitorEvent.create({
      data: {
        organizationId, field: change.field, label: change.label, previousValue: change.previous, currentValue: change.current,
        source: result.source, retrievedAt: new Date(result.retrievedAt),
      },
    });
  }
  await db.carrierMonitorEvent.create({
    data: { organizationId, field: "_baseline", label: "Baseline", currentValue: JSON.stringify(next), source: result.source, retrievedAt: new Date(result.retrievedAt) },
  });
  const text = changes.map((c) => `${c.label}: ${c.previous ?? "not previously on file"} → ${c.current}`).join("\n");
  await notifyOrg(organizationId, "carrier_change", "A public carrier record changed", text, "/app/safety", `carrier:${organizationId}:${result.retrievedAt}`, "carrier_change", { changes: text, recordsUrl: `${brand.url}/app/safety` });
  return { status: "changed" as const, changes: changes.length };
}

async function soda(dataset: string, usdot: string): Promise<Record<string, unknown>[]> {
  const base = process.env.SOCRATA_BASE_URL ?? "https://data.transportation.gov";
  const params = new URLSearchParams({ $where: `dot_number=${Number(usdot)}`, $limit: "100" });
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.SOCRATA_APP_TOKEN) headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  const res = await fetch(`${base}/resource/${dataset}.json?${params}`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`socrata_${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("socrata_shape");
  return rows as Record<string, unknown>[];
}

export async function importPublicSafety(organizationId: string) {
  const schedule = await getSetting("operations.schedule");
  if (!schedule.safetyImportEnabled) return { status: "disabled" as const };
  const org = await db.organization.findUnique({ where: { id: organizationId }, select: { usdotNumber: true, deletedAt: true } });
  if (!org || org.deletedAt || !org.usdotNumber) return { status: "skipped" as const };
  const retrievedAt = new Date();
  let inspections = 0;
  let crashes = 0;
  let inspectionError: string | null = null;
  let crashError: string | null = null;
  try {
    for (const row of await soda(INSPECTION_DATASET, org.usdotNumber)) {
      const mapped = mapInspection(row);
      if (!mapped) continue;
      const hash = contentHash(mapped);
      const existing = await db.publicInspection.findUnique({ where: { organizationId_sourceId: { organizationId, sourceId: mapped.sourceId } } });
      if (existing?.contentHash === hash) continue;
      await db.publicInspection.upsert({
        where: { organizationId_sourceId: { organizationId, sourceId: mapped.sourceId } },
        create: { organizationId, ...mapped, inspectedOn: mapped.inspectedOn ? new Date(mapped.inspectedOn) : null, contentHash: hash, source: `FMCSA Vehicle Inspection File (${INSPECTION_DATASET})`, retrievedAt },
        update: { ...mapped, inspectedOn: mapped.inspectedOn ? new Date(mapped.inspectedOn) : null, contentHash: hash, retrievedAt },
      });
      inspections++;
    }
  } catch (err) {
    inspectionError = String(err).slice(0, 200);
  }
  try {
    for (const row of await soda(CRASH_DATASET, org.usdotNumber)) {
      const mapped = mapCrash(row);
      if (!mapped) continue;
      const hash = contentHash(mapped);
      const existing = await db.publicCrash.findUnique({ where: { organizationId_sourceId: { organizationId, sourceId: mapped.sourceId } } });
      if (existing?.contentHash === hash) continue;
      await db.publicCrash.upsert({
        where: { organizationId_sourceId: { organizationId, sourceId: mapped.sourceId } },
        create: { organizationId, ...mapped, crashDate: mapped.crashDate ? new Date(mapped.crashDate) : null, contentHash: hash, source: `FMCSA Crash File (${CRASH_DATASET})`, retrievedAt },
        update: { ...mapped, crashDate: mapped.crashDate ? new Date(mapped.crashDate) : null, contentHash: hash, retrievedAt },
      });
      crashes++;
    }
  } catch (err) {
    crashError = String(err).slice(0, 200);
  }
  if (inspections || crashes) {
    await notifyOrg(organizationId, "public_safety", "New public inspection or crash records", `${inspections} inspection updates, ${crashes} crash updates.`, "/app/safety", `safety:${organizationId}:${retrievedAt.toISOString().slice(0, 10)}`);
  }
  return { status: inspectionError && crashError ? "unavailable" as const : "ok" as const, inspections, crashes, inspectionError, crashError };
}

export async function listPublicSafety(ctx: TenantContext) {
  assertPermission(ctx, "org:read");
  await assertEntitlement(ctx.organizationId, "feature.public_safety");
  const [inspections, crashes, internalInspections, accidents, events] = await Promise.all([
    db.publicInspection.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { inspectedOn: "desc" }, take: 100 }),
    db.publicCrash.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { crashDate: "desc" }, take: 100 }),
    db.inspectionRecord.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { inspectedOn: "desc" }, take: 50, include: { vehicle: { select: { unitNumber: true } } } }),
    db.accidentRecord.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { occurredAt: "desc" }, take: 50 }),
    db.carrierMonitorEvent.findMany({ where: { organizationId: ctx.organizationId, field: { not: "_baseline" } }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return { inspections, crashes, internalInspections, accidents, events };
}

export async function buildMonthlyReport(organizationId: string, now = new Date()) {
  const schedule = await getSetting("operations.schedule");
  if (!schedule.monthlyReportEnabled) return { status: "disabled" as const };
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const existing = await db.monthlyReport.findUnique({ where: { organizationId_periodYear_periodMonth: { organizationId, periodYear: year, periodMonth: month } } });
  if (existing?.emailedAt) return { status: "already_sent" as const };
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 30 * 86_400_000);
  const [tasks, docs, drivers, vehicles, events, inspections, crashes, unfiled, queries] = await Promise.all([
    db.complianceTask.findMany({ where: { organizationId, status: { in: ["NOT_STARTED", "IN_PROGRESS", "OVERDUE"] } }, select: { title: true, dueOn: true, status: true }, take: 40 }),
    db.document.findMany({ where: { organizationId, deletedAt: null, expiresOn: { not: null, lte: soon } }, select: { title: true, expiresOn: true }, take: 40 }),
    db.driver.findMany({ where: { organizationId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true } }),
    db.vehicle.findMany({ where: { organizationId, status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } }, select: { unitNumber: true, inspectionExpiresOn: true } }),
    db.carrierMonitorEvent.findMany({ where: { organizationId, field: { not: "_baseline" }, createdAt: { gte: new Date(now.getTime() - 32 * 86_400_000) } }, take: 15 }),
    db.publicInspection.findMany({ where: { organizationId, retrievedAt: { gte: new Date(now.getTime() - 32 * 86_400_000) } }, take: 10 }),
    db.publicCrash.findMany({ where: { organizationId, retrievedAt: { gte: new Date(now.getTime() - 32 * 86_400_000) } }, take: 10 }),
    db.unfiledDocument.count({ where: { organizationId, status: "UNFILED" } }),
    db.clearinghouseQuery.findMany({ where: { organizationId }, select: { kind: true, completedOn: true, nextDueOn: true, driver: { select: { firstName: true, lastName: true } } }, take: 30 }),
  ]);
  const overdue = tasks.filter((t) => t.status === "OVERDUE" || (t.dueOn && t.dueOn.toISOString().slice(0, 10) < today));
  const upcoming = tasks.filter((t) => t.dueOn && t.dueOn.toISOString().slice(0, 10) >= today);
  const sections = [
    { heading: "Overdue tasks", lines: overdue.map((t) => t.title) },
    { heading: "Upcoming tasks", lines: upcoming.map((t) => `${t.title}${t.dueOn ? ` (${t.dueOn.toISOString().slice(0, 10)})` : ""}`) },
    { heading: "Documents expiring within 30 days", lines: docs.map((d) => `${d.title}${d.expiresOn ? ` (${d.expiresOn.toISOString().slice(0, 10)})` : ""}`) },
    { heading: "Drivers on file", lines: drivers.map((d) => `${d.firstName} ${d.lastName}`) },
    { heading: "Vehicle inspection dates you entered", lines: vehicles.map((v) => `${v.unitNumber ?? "Vehicle"}${v.inspectionExpiresOn ? `: ${v.inspectionExpiresOn.toISOString().slice(0, 10)}` : ": no date entered"}`) },
    { heading: "Public record changes this month", lines: events.map((e) => `${e.label}: ${e.previousValue ?? "blank"} → ${e.currentValue ?? "blank"}`) },
    { heading: "Public inspections retrieved this month", lines: inspections.map((i) => `${i.inspectedOn?.toISOString().slice(0, 10) ?? "date not in the file"} ${i.location ?? ""}`.trim()) },
    { heading: "Public crashes retrieved this month", lines: crashes.map((c) => `${c.crashDate?.toISOString().slice(0, 10) ?? "date not in the file"} ${c.classification ?? ""}`.trim()) },
    { heading: "Unfiled forwarded documents", lines: unfiled ? [`${unfiled} waiting in the inbox`] : [] },
    { heading: "Clearinghouse records you stored", lines: queries.map((q) => `${q.driver.firstName} ${q.driver.lastName}: ${q.kind}${q.nextDueOn ? `, next date ${q.nextDueOn.toISOString().slice(0, 10)}` : ""}`) },
    { heading: "Suggested next step", lines: ["Open the dashboard and file anything still in the inbox, then upload a record for any blank checklist line. This summary does not say which rules apply to you."] },
  ];
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const lines = reportText(`${brand.name} summary ${period}`, sections);
  const pdf = textPdf(lines);
  const key = `org/${organizationId}/reports/${period}.pdf`;
  await getStorage().put(key, pdf, "application/pdf");
  const report = await db.monthlyReport.upsert({
    where: { organizationId_periodYear_periodMonth: { organizationId, periodYear: year, periodMonth: month } },
    create: { organizationId, periodYear: year, periodMonth: month, summary: sections, storageKey: key },
    update: { summary: sections, storageKey: key },
  });
  await notifyOrg(organizationId, "monthly_report", `Summary for ${period}`, lines.slice(0, 12).join("\n"), `/app/reports/monthly/${report.id}`, `monthly:${report.id}`, "monthly_report", { period, summary: lines.slice(2, 18).join("\n"), reportUrl: `${brand.url}/app/reports/monthly/${report.id}` });
  await db.monthlyReport.update({ where: { id: report.id }, data: { emailedAt: new Date() } });
  return { status: "sent" as const, id: report.id };
}

const querySchema = z.object({
  driverId: z.string().uuid(),
  kind: z.enum(["PRE_EMPLOYMENT", "ANNUAL", "OTHER"]),
  completedOn: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

export async function addClearinghouseQuery(ctx: TenantContext, input: unknown) {
  await assertCanWrite(ctx, "drivers:write", "feature.clearinghouse");
  const parsed = querySchema.parse(input);
  if (!(await db.driver.findFirst({ where: { ...driverScope(ctx), id: parsed.driverId }, select: { id: true } }))) throw new NotFoundError("Driver");
  const completed = parsed.completedOn ? parseIsoDate(parsed.completedOn) : null;
  const deadlines = await getSetting("clearinghouse.deadlines");
  const next = nextClearinghouseDue(parsed.kind, completed, deadlines.validated);
  const row = await db.clearinghouseQuery.create({
    data: { organizationId: ctx.organizationId, driverId: parsed.driverId, kind: parsed.kind, completedOn: completed, nextDueOn: next, notes: parsed.notes || null },
  });
  if (completed) await db.driver.update({ where: { id: parsed.driverId }, data: { lastClearinghouseQueryOn: completed } });
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "clearinghouse.record", targetType: "driver", targetId: parsed.driverId });
  return row;
}

export async function listClearinghouse(ctx: TenantContext) {
  assertPermission(ctx, "drivers:read");
  await assertEntitlement(ctx.organizationId, "feature.clearinghouse");
  const deadlines = await getSetting("clearinghouse.deadlines");
  const queries = await db.clearinghouseQuery.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    include: { driver: { select: { id: true, firstName: true, lastName: true } } },
  });
  return { queries, deadlinesValidated: deadlines.validated, officialUrl: CLEARINGHOUSE_URL };
}

const applicationSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional(),
  license: z.string().trim().max(80).optional(),
  experience: z.string().trim().max(2000).optional(),
  employmentHistory: z.string().trim().max(4000).optional(),
  consent: z.literal("yes"),
});

export async function createApplicationLink(ctx: TenantContext) {
  await assertCanWrite(ctx, "drivers:write", "feature.driver_applications");
  const token = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.driverApplication.create({
    data: { organizationId: ctx.organizationId, tokenHash, expiresAt: new Date(Date.now() + 14 * 86_400_000) },
  });
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "application.link_created", targetType: "organization", targetId: ctx.organizationId });
  return `${brand.url}/apply/${token}`;
}

export async function submitApplication(token: string, input: unknown) {
  const parsed = applicationSchema.parse(input);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const app = await db.driverApplication.findUnique({ where: { tokenHash } });
  if (!app || app.status !== "OPEN" || app.expiresAt < new Date()) throw new Error("This application link is no longer open.");
  const checklist = Object.fromEntries(ONBOARDING_STEPS.map((step) => [step, false]));
  await db.driverApplication.update({
    where: { id: app.id },
    data: { status: "SUBMITTED", applicant: { ...parsed, checklist }, consentAt: new Date(), submittedAt: new Date() },
  });
  await notifyOrg(app.organizationId, "application_submitted", "A driver application was submitted", `${parsed.firstName} ${parsed.lastName} submitted an application.`, "/app/hiring", `application:${app.id}`, "application_submitted", { applicantName: `${parsed.firstName} ${parsed.lastName}`, applicationsUrl: `${brand.url}/app/hiring` });
  return { ok: true };
}

export async function listApplications(ctx: TenantContext) {
  assertPermission(ctx, "drivers:read");
  await assertEntitlement(ctx.organizationId, "feature.driver_applications");
  return db.driverApplication.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { createdAt: "desc" }, take: 100 });
}

export async function setOnboardingStep(ctx: TenantContext, id: string, step: string, done: boolean) {
  await assertCanWrite(ctx, "drivers:write", "feature.driver_applications");
  if (!(ONBOARDING_STEPS as readonly string[]).includes(step)) throw new Error("Unknown step");
  const app = await db.driverApplication.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!app) throw new NotFoundError("Application");
  const applicant = (app.applicant ?? {}) as { checklist?: Record<string, boolean> };
  const checklist = { ...(applicant.checklist ?? {}), [step]: done };
  await db.driverApplication.update({ where: { id: app.id }, data: { applicant: { ...applicant, checklist } as Prisma.InputJsonValue } });
}

const accidentSchema = z.object({
  occurredAt: z.string().min(1),
  location: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(4000),
  driverId: z.string().uuid().optional().or(z.literal("")),
  vehicleId: z.string().uuid().optional().or(z.literal("")),
  injuries: z.coerce.number().int().min(0).max(999).optional(),
  fatalities: z.coerce.number().int().min(0).max(999).optional(),
  towed: z.enum(["yes", "no", "unknown"]).optional(),
  insuranceClaimRef: z.string().max(120).optional(),
  correctiveAction: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
  postAccidentTest: z.enum(["NOT_RECORDED", "COMPLETED", "NOT_APPLICABLE"]).optional(),
});

export async function createAccident(ctx: TenantContext, input: z.input<typeof accidentSchema>) {
  await assertCanWrite(ctx, "org:update", "feature.accident_register");
  const parsed = accidentSchema.parse(input);
  const occurredAt = new Date(parsed.occurredAt);
  if (Number.isNaN(occurredAt.getTime())) throw new Error("Enter a valid date.");
  if (parsed.driverId && !(await db.driver.findFirst({ where: { ...driverScope(ctx), id: parsed.driverId } }))) throw new NotFoundError("Driver");
  if (parsed.vehicleId && !(await db.vehicle.findFirst({ where: { ...vehicleScope(ctx), id: parsed.vehicleId } }))) throw new NotFoundError("Vehicle");
  const row = await db.accidentRecord.create({
    data: {
      organizationId: ctx.organizationId, occurredAt, location: parsed.location, description: parsed.description,
      driverId: parsed.driverId || null, vehicleId: parsed.vehicleId || null,
      injuries: parsed.injuries, fatalities: parsed.fatalities,
      towed: parsed.towed === "yes" ? true : parsed.towed === "no" ? false : null,
      insuranceClaimRef: parsed.insuranceClaimRef || null, correctiveAction: parsed.correctiveAction || null, notes: parsed.notes || null,
      postAccidentTest: parsed.postAccidentTest ?? "NOT_RECORDED",
    },
  });
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "accident.create", targetType: "accident", targetId: row.id });
  return row;
}

export async function listAccidents(ctx: TenantContext) {
  assertPermission(ctx, "org:read");
  await assertEntitlement(ctx.organizationId, "feature.accident_register");
  return db.accidentRecord.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { occurredAt: "desc" },
    include: { driver: { select: { firstName: true, lastName: true } }, vehicle: { select: { unitNumber: true } } },
  });
}

export function accidentsCsv(rows: Awaited<ReturnType<typeof listAccidents>>) {
  const header = ["occurred_at", "location", "driver", "vehicle", "injuries", "fatalities", "towed", "description"];
  const lines = rows.map((r) => [r.occurredAt.toISOString(), r.location, r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : "", r.vehicle?.unitNumber ?? "", r.injuries ?? "", r.fatalities ?? "", r.towed === null ? "" : r.towed ? "yes" : "no", r.description.replaceAll("\n", " ")].map((c) => `"${String(c).replaceAll("\"", "\"\"")}"`).join(","));
  return [header.join(","), ...lines].join("\n");
}

export async function exportDriverQualification(ctx: TenantContext, driverId: string) {
  await assertCanWrite(ctx, "documents:read", "feature.dq_files");
  const driver = await db.driver.findFirst({ where: { ...driverScope(ctx), id: driverId } });
  if (!driver) throw new NotFoundError("Driver");
  const docs = await db.document.findMany({
    where: { organizationId: ctx.organizationId, driverId, deletedAt: null },
    include: { currentVersion: true },
  });
  const files: { name: string; body: Buffer }[] = [];
  const index = ["Driver qualification package", `${driver.firstName} ${driver.lastName}`, "This package contains documents stored in the account. It is a checklist export, not a statement that the file meets 49 CFR 391.", ""];
  for (const doc of docs) {
    index.push(`- ${doc.title} [${doc.category}]${doc.dqItemKey ? ` item ${doc.dqItemKey}` : ""}${doc.expiresOn ? ` expires ${doc.expiresOn.toISOString().slice(0, 10)}` : ""}`);
    if (doc.currentVersion?.scanStatus === "CLEAN") {
      const body = await getStorage().get(doc.currentVersion.storageKey);
      files.push({ name: `${doc.category}/${doc.currentVersion.fileName}`, body });
    }
  }
  files.unshift({ name: "index.txt", body: Buffer.from(index.join("\n")) });
  return { filename: `dq-${driver.lastName}.zip`, body: storedZip(files) };
}

async function notifyOrg(organizationId: string, type: string, title: string, body: string, linkPath: string, dedupe: string, template?: "monthly_report" | "carrier_change" | "unfiled_documents" | "application_submitted" | "weekly_digest", extra: Record<string, string> = {}) {
  const members = await db.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE", userId: { not: null } },
    include: { user: { select: { id: true, name: true, email: true, status: true, notificationPrefs: true } }, role: { select: { key: true } } },
  });
  const org = await db.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  for (const m of members) {
    if (!m.user || m.user.status !== "ACTIVE" || m.role.key === "org.driver") continue;
    const inAppOff = m.user.notificationPrefs.some((p) => p.channel === "IN_APP" && p.enabled === false && (p.type === type || p.type === "*"));
    if (!inAppOff) {
      await db.notification.createMany({
        data: [{ organizationId, userId: m.user.id, type, title, body: body.slice(0, 2000), linkPath, dedupeKey: `${dedupe}:${m.user.id}` }],
        skipDuplicates: true,
      });
    }
    const emailOff = m.user.notificationPrefs.some((p) => p.channel === "EMAIL" && p.enabled === false && (p.type === type || p.type === "*"));
    if (emailOff || !template) continue;
    try {
      await sendTemplatedEmail(template, m.user.email, { name: m.user.name, companyName: org?.name ?? "your company", count: extra.count ?? "", ...extra }, { idempotencyKey: `${dedupe}:${m.user.id}` });
    } catch (err) {
      logger.warn("operations.email_failed", { type, err: String(err) });
    }
  }
}

export async function remindUnfiled() {
  const rows = await db.unfiledDocument.groupBy({ by: ["organizationId"], where: { status: "UNFILED" }, _count: true });
  for (const row of rows) {
    await notifyOrg(row.organizationId, "unfiled_documents", "Documents are still unfiled", `${row._count} documents are waiting.`, "/app/documents/inbox", `unfiled:${row.organizationId}:${new Date().toISOString().slice(0, 10)}`, "unfiled_documents", { count: String(row._count), inboxUrl: `${brand.url}/app/documents/inbox` });
  }
  return rows.length;
}

export async function runWeeklyDigest(now = new Date()) {
  const schedule = await getSetting("operations.schedule");
  if (!schedule.weeklyDigestEnabled || now.getUTCDay() !== 1) return { skipped: true as const };
  const orgs = await db.organization.findMany({ where: { deletedAt: null }, select: { id: true, name: true } });
  let sent = 0;
  for (const org of orgs) {
    const due = await db.complianceTask.count({ where: { organizationId: org.id, status: { in: ["NOT_STARTED", "IN_PROGRESS", "OVERDUE"] }, dueOn: { lte: new Date(now.getTime() + 7 * 86_400_000) } } });
    if (!due) continue;
    await notifyOrg(org.id, "weekly_digest", "Deadlines in the next 7 days", `${due} tasks are due or overdue in the next week.`, "/app/compliance", `weekly:${org.id}:${now.toISOString().slice(0, 10)}`, "weekly_digest", { summary: `${due} tasks are due or overdue in the next week.`, appUrl: `${brand.url}/app/compliance` });
    sent++;
  }
  return { sent };
}

export async function recordJob(name: string, status: string, detail?: string, stats?: unknown) {
  await db.backgroundJobRun.create({ data: { name, status, detail: detail?.slice(0, 500), stats: stats as Prisma.InputJsonValue, finishedAt: new Date() } });
}

export function consortiumAvailable() {
  return false;
}

export function filingAvailable() {
  return false;
}
