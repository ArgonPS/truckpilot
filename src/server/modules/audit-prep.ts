import "server-only";
import { zipSync, strToU8 } from "fflate";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, AuthorizationError, type TenantContext } from "@/server/auth/session";
import { getEntitlements, EntitlementError } from "@/server/modules/billing";
import { assertCanWrite, NotFoundError } from "@/server/modules/scope";
import { getStorage } from "@/server/providers/storage";
import { getSetting } from "@/server/settings";
import { logger } from "@/lib/logger";

export class AuditPrepError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditPrepError";
  }
}

export const AUDIT_DISCLAIMER =
  "This workspace organizes your own records so they are easy to find. It is not an audit, it does not check your records against the regulations, and it cannot predict the outcome of a government audit or review. The checklist is an organizational aid pending professional review.";

export type AutoStatus = "MET" | "MISSING" | "EXPIRED" | "PENDING";
export type ManualStatus = "MET" | "NOT_APPLICABLE";
export const PACKAGE_MAX_BYTES = 250 * 1024 * 1024;
const FEATURE = "feature.audit_center";

/** The workspace covers the whole fleet, so members limited to some drivers/vehicles can't use it. */
function assertWholeFleet(ctx: TenantContext) {
  assertPermission(ctx, "audit:prepare");
  if (ctx.scopedDriverIds.length || ctx.scopedVehicleIds.length) {
    throw new AuthorizationError("Audit preparation covers the whole fleet. Ask an owner to remove your driver or vehicle limits.");
  }
}

async function assertCanRead(ctx: TenantContext) {
  assertWholeFleet(ctx);
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has(FEATURE)) throw new EntitlementError(FEATURE, "Audit preparation isn't included in your plan.");
}

async function assertCanEdit(ctx: TenantContext) {
  assertWholeFleet(ctx);
  await assertCanWrite(ctx, "audit:prepare", FEATURE);
}

export function effectiveStatus(item: { autoStatus: string; manualStatus: string | null }) {
  return (item.manualStatus ?? item.autoStatus) as AutoStatus | ManualStatus;
}

/** Share of items that are on file, marked kept elsewhere, or marked not applicable. */
export function readinessPercent(items: { autoStatus: string; manualStatus: string | null }[]) {
  if (!items.length) return 0;
  const done = items.filter((i) => ["MET", "NOT_APPLICABLE"].includes(effectiveStatus(i))).length;
  return Math.round((done / items.length) * 100);
}

type DocLite = { id: string; category: string; driverId: string | null; vehicleId: string | null; dqItemKey: string | null; status: string; expiresOn: Date | null; createdAt: Date };

export function autoStatusFor(doc: DocLite | null | undefined, tracksExpiration: boolean, today: Date): AutoStatus {
  if (!doc) return "MISSING";
  if (doc.status !== "ACTIVE") return "PENDING";
  if (tracksExpiration && doc.expiresOn && doc.expiresOn < today) return "EXPIRED";
  return "MET";
}

interface Desired {
  key: string; label: string; section: string; scope: "org" | "vehicle" | "driver"; subjectId: string | null; subjectLabel: string | null;
  categories: string[]; match: "category" | "linked" | "dq"; tracksExpiration: boolean; dqItemKey?: string; sortOrder: number;
}

async function desiredItems(orgId: string): Promise<Desired[]> {
  const [cfg, dq, vehicles, drivers] = await Promise.all([
    getSetting("audit.checklist"),
    getSetting("dq.checklist"),
    db.vehicle.findMany({ where: { organizationId: orgId, status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } }, select: { id: true, unitNumber: true, vin: true }, orderBy: [{ unitNumber: "asc" }, { createdAt: "asc" }] }),
    db.driver.findMany({ where: { organizationId: orgId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
  ]);
  const out: Desired[] = [];
  let n = 0;
  for (const i of cfg.items.filter((x) => x.scope === "org")) {
    out.push({ key: i.key, label: i.label, section: i.section, scope: "org", subjectId: null, subjectLabel: null, categories: i.categories, match: i.match, tracksExpiration: i.tracksExpiration, sortOrder: n++ });
  }
  for (const v of vehicles) {
    const label = v.unitNumber ? `Unit ${v.unitNumber}` : v.vin ? `VIN …${v.vin.slice(-6)}` : "Unnumbered vehicle";
    for (const i of cfg.items.filter((x) => x.scope === "vehicle")) {
      out.push({ key: `${i.key}:${v.id}`, label: i.label, section: i.section, scope: "vehicle", subjectId: v.id, subjectLabel: label, categories: i.categories, match: i.match, tracksExpiration: i.tracksExpiration, sortOrder: n++ });
    }
  }
  if (cfg.includeDriverFiles) {
    for (const d of drivers) {
      for (const i of dq) {
        out.push({ key: `dq_${i.key}:${d.id}`, label: i.label, section: "Driver qualification files", scope: "driver", subjectId: d.id, subjectLabel: `${d.firstName} ${d.lastName}`, categories: [i.category], match: "dq", dqItemKey: i.key, tracksExpiration: i.tracksExpiration, sortOrder: n++ });
      }
    }
  }
  return out;
}

function resolveDoc(want: Desired, docs: DocLite[], linkedId: string | null): DocLite | null {
  if (want.match === "linked") return docs.find((d) => d.id === linkedId) ?? null;
  // docs are newest first
  if (want.match === "dq") return docs.find((d) => d.driverId === want.subjectId && d.dqItemKey === want.dqItemKey) ?? null;
  const inScope = (d: DocLite) => (want.scope === "vehicle" ? d.vehicleId === want.subjectId : !d.driverId && !d.vehicleId);
  return docs.find((d) => inScope(d) && want.categories.includes(d.category)) ?? (linkedId ? docs.find((d) => d.id === linkedId) ?? null : null);
}

/** Rebuilds the item list from the current fleet and documents. Manual statuses, notes and links are kept. */
async function evaluate(orgId: string, prepId: string) {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const [wanted, docs, existing] = await Promise.all([
    desiredItems(orgId),
    db.document.findMany({ where: { organizationId: orgId, deletedAt: null }, select: { id: true, category: true, driverId: true, vehicleId: true, dqItemKey: true, status: true, expiresOn: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    db.auditItem.findMany({ where: { auditPreparationId: prepId } }),
  ]);
  const byKey = new Map(existing.map((e) => [e.key, e]));
  const wantedKeys = new Set(wanted.map((w) => w.key));
  const creates: Prisma.AuditItemCreateManyInput[] = [];
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  const final: { autoStatus: string; manualStatus: string | null }[] = [];
  for (const w of wanted) {
    const prev = byKey.get(w.key);
    const doc = resolveDoc(w, docs, prev?.documentId ?? null);
    const autoStatus = autoStatusFor(doc, w.tracksExpiration, today);
    const data = { label: w.label, section: w.section, scope: w.scope, subjectId: w.subjectId, subjectLabel: w.subjectLabel, documentId: doc?.id ?? null, autoStatus, isSatisfied: autoStatus === "MET", sortOrder: w.sortOrder };
    final.push({ autoStatus, manualStatus: prev?.manualStatus ?? null });
    if (!prev) creates.push({ organizationId: orgId, auditPreparationId: prepId, key: w.key, ...data });
    else if (prev.documentId !== data.documentId || prev.autoStatus !== autoStatus || prev.sortOrder !== w.sortOrder || prev.label !== w.label || prev.subjectLabel !== w.subjectLabel || prev.section !== w.section) {
      updates.push(db.auditItem.update({ where: { id: prev.id }, data }));
    }
  }
  const stale = existing.filter((e) => !wantedKeys.has(e.key)).map((e) => e.id);
  const pct = readinessPercent(final);
  await db.$transaction([
    ...(stale.length ? [db.auditItem.deleteMany({ where: { id: { in: stale } } })] : []),
    ...(creates.length ? [db.auditItem.createMany({ data: creates })] : []),
    ...updates,
    db.auditPreparation.update({ where: { id: prepId }, data: { readinessPercent: pct, lastEvaluatedAt: new Date() } }),
  ]);
  return pct;
}

export async function listAuditPreps(ctx: TenantContext) {
  await assertCanRead(ctx);
  return db.auditPreparation.findMany({ where: { organizationId: ctx.organizationId, status: { not: "ARCHIVED" } }, orderBy: { createdAt: "desc" }, take: 50 });
}

const createSchema = z.object({
  title: z.string().trim().min(2, "Add a name").max(120),
  auditNoticeReceivedOn: z.string().trim().optional().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null)),
});

export async function createAuditPrep(ctx: TenantContext, input: z.input<typeof createSchema>) {
  await assertCanEdit(ctx);
  const data = createSchema.parse(input);
  const prep = await db.$transaction(async (tx) => {
    const p = await tx.auditPreparation.create({ data: { organizationId: ctx.organizationId, title: data.title, auditNoticeReceivedOn: data.auditNoticeReceivedOn, status: "IN_PROGRESS", createdById: ctx.userId } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "audit_prep.create", targetType: "audit_preparation", targetId: p.id }, tx);
    return p;
  });
  await evaluate(ctx.organizationId, prep.id);
  return prep;
}

async function findPrep(ctx: TenantContext, id: string) {
  const prep = await db.auditPreparation.findFirst({ where: { id, organizationId: ctx.organizationId, status: { not: "ARCHIVED" } } });
  if (!prep) throw new NotFoundError("Audit workspace");
  return prep;
}

/** Re-evaluates (cheap) when the workspace is opened, then returns it grouped by section. */
export async function getAuditPrep(ctx: TenantContext, id: string, opts: { refresh?: boolean } = { refresh: true }) {
  await assertCanRead(ctx);
  const prep = await findPrep(ctx, id);
  const ent = await getEntitlements(ctx.organizationId);
  if (opts.refresh && ent.access.canWrite) await evaluate(ctx.organizationId, prep.id);
  const [fresh, items] = await Promise.all([
    db.auditPreparation.findUniqueOrThrow({ where: { id: prep.id } }),
    db.auditItem.findMany({
      where: { auditPreparationId: prep.id, organizationId: ctx.organizationId },
      include: { document: { select: { id: true, title: true, expiresOn: true, status: true, currentVersion: { select: { fileName: true } } } } },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  const sections = new Map<string, typeof items>();
  for (const i of items) sections.set(i.section, [...(sections.get(i.section) ?? []), i]);
  const counts = { MET: 0, MISSING: 0, EXPIRED: 0, PENDING: 0, NOT_APPLICABLE: 0 } as Record<string, number>;
  for (const i of items) counts[effectiveStatus(i)]++;
  return { prep: fresh, sections: [...sections.entries()].map(([name, list]) => ({ name, items: list })), counts, total: items.length };
}

const overrideSchema = z.object({
  manualStatus: z.enum(["MET", "NOT_APPLICABLE", ""]).transform((v) => (v || null) as ManualStatus | null),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
});

export async function setItemOverride(ctx: TenantContext, prepId: string, itemId: string, input: z.input<typeof overrideSchema>) {
  await assertCanEdit(ctx);
  const prep = await findPrep(ctx, prepId);
  const data = overrideSchema.parse(input);
  if (data.manualStatus && !data.note) throw new AuditPrepError("Add a short note saying where the record is kept or why it doesn't apply.");
  const item = await db.auditItem.findFirst({ where: { id: itemId, auditPreparationId: prep.id, organizationId: ctx.organizationId } });
  if (!item) throw new NotFoundError("Checklist item");
  await db.$transaction(async (tx) => {
    await tx.auditItem.update({ where: { id: item.id }, data: { manualStatus: data.manualStatus, note: data.note } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "audit_prep.item_override", targetType: "audit_item", targetId: item.id, metadata: { manualStatus: data.manualStatus } }, tx);
  });
  await evaluate(ctx.organizationId, prep.id);
}

/** Links one of the organization's documents to a checklist item (used for "linked" items and after an upload). */
export async function linkItemDocument(ctx: TenantContext, prepId: string, itemId: string, documentId: string | null) {
  await assertCanEdit(ctx);
  const prep = await findPrep(ctx, prepId);
  const item = await db.auditItem.findFirst({ where: { id: itemId, auditPreparationId: prep.id, organizationId: ctx.organizationId } });
  if (!item) throw new NotFoundError("Checklist item");
  if (documentId) {
    const doc = await db.document.findFirst({ where: { id: documentId, organizationId: ctx.organizationId, deletedAt: null }, select: { id: true } });
    if (!doc) throw new NotFoundError("Document");
  }
  await db.$transaction(async (tx) => {
    await tx.auditItem.update({ where: { id: item.id }, data: { documentId } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "audit_prep.item_link", targetType: "audit_item", targetId: item.id, metadata: { documentId } }, tx);
  });
  await evaluate(ctx.organizationId, prep.id);
}

export async function archiveAuditPrep(ctx: TenantContext, prepId: string) {
  await assertCanEdit(ctx);
  const prep = await findPrep(ctx, prepId);
  await db.$transaction(async (tx) => {
    await tx.auditPreparation.update({ where: { id: prep.id }, data: { status: "ARCHIVED" } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "audit_prep.archive", targetType: "audit_preparation", targetId: prep.id }, tx);
  });
}

/** Organization-level documents a customer can link to a checklist item. */
export async function linkableDocuments(ctx: TenantContext) {
  await assertCanRead(ctx);
  return db.document.findMany({ where: { organizationId: ctx.organizationId, deletedAt: null, status: "ACTIVE", driverId: null, vehicleId: null }, select: { id: true, title: true, category: true }, orderBy: { createdAt: "desc" }, take: 200 });
}

// ── Package ──

const clean = (s: string) => s.replace(/[^A-Za-z0-9 ._()-]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "item";
const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const STATUS_LABEL: Record<string, string> = { MET: "On file", MISSING: "Missing", EXPIRED: "Expired", PENDING: "Security scan pending", NOT_APPLICABLE: "Marked not applicable" };

export function buildIndexCsv(rows: { section: string; subject: string | null; label: string; status: string; note: string | null; title: string | null; expiresOn: Date | null; path: string | null }[]) {
  const head = ["Section", "Driver or vehicle", "Item", "Status", "Your note", "Document", "Expires", "File in package"];
  const lines = rows.map((r) => [r.section, r.subject ?? "Company", r.label, STATUS_LABEL[r.status] ?? r.status, r.note, r.title, r.expiresOn?.toISOString().slice(0, 10) ?? "", r.path ?? "Not included"].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}

/**
 * Builds a ZIP of the current clean version of every document in the workspace, foldered by section and
 * driver/vehicle, with INDEX.csv and README.txt. Files that would push the package past the size cap are
 * listed in the index but left out.
 */
export async function generateAuditPackage(ctx: TenantContext, prepId: string) {
  await assertCanRead(ctx);
  const { prep, sections } = await getAuditPrep(ctx, prepId, { refresh: true });
  const docIds = [...new Set(sections.flatMap((s) => s.items.map((i) => i.documentId).filter((x): x is string => !!x)))];
  const docs = await db.document.findMany({
    where: { id: { in: docIds }, organizationId: ctx.organizationId, deletedAt: null, status: "ACTIVE" },
    select: { id: true, title: true, expiresOn: true, currentVersion: { select: { storageKey: true, fileName: true, sizeBytes: true, scanStatus: true } } },
  });
  const byId = new Map(docs.map((d) => [d.id, d]));
  const storage = getStorage();
  const files: Record<string, Uint8Array> = {};
  const fetched = new Map<string, string>();
  const used = new Set<string>();
  let total = 0;
  let skipped = 0;
  const rows: Parameters<typeof buildIndexCsv>[0] = [];
  for (const s of sections) {
    for (const i of s.items) {
      const doc = i.documentId ? byId.get(i.documentId) : undefined;
      const v = doc?.currentVersion;
      let filePath: string | null = null;
      if (doc && v && v.scanStatus === "CLEAN") {
        if (fetched.has(doc.id)) filePath = fetched.get(doc.id)!;
        else if (total + v.sizeBytes <= PACKAGE_MAX_BYTES) {
          try {
            const bytes = await storage.get(v.storageKey);
            const ext = v.fileName.includes(".") ? v.fileName.slice(v.fileName.lastIndexOf(".")) : "";
            const base = [clean(s.name), ...(i.subjectLabel ? [clean(i.subjectLabel)] : []), clean(i.label)].join("/");
            let p = `${base}${ext}`;
            for (let k = 2; used.has(p); k++) p = `${base} (${k})${ext}`;
            used.add(p);
            files[p] = new Uint8Array(bytes);
            total += bytes.length;
            fetched.set(doc.id, p);
            filePath = p;
          } catch (err) {
            logger.error("audit_package.fetch_failed", { err: String(err) });
          }
        } else skipped++;
      }
      rows.push({ section: s.name, subject: i.subjectLabel, label: i.label, status: effectiveStatus(i), note: i.note, title: doc?.title ?? null, expiresOn: doc?.expiresOn ?? null, path: filePath });
    }
  }
  const generated = new Date();
  files["INDEX.csv"] = strToU8(buildIndexCsv(rows));
  files["README.txt"] = strToU8([
    `${prep.title}`,
    `Prepared with TruckPilot Pro for ${ctx.organizationName} on ${generated.toISOString().slice(0, 10)}.`,
    "",
    "INDEX.csv lists every checklist item, its status, and where its document is in this package.",
    skipped ? `${skipped} file(s) were left out because the package reached its size limit. Download them from the Documents page.` : "",
    "",
    AUDIT_DISCLAIMER,
  ].filter((l, idx, a) => l !== "" || a[idx - 1] !== "").join("\r\n"));
  const zip = zipSync(files, { level: 6 });
  await db.$transaction(async (tx) => {
    await tx.auditPreparation.update({ where: { id: prep.id }, data: { packageGeneratedAt: generated } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "audit_prep.package", targetType: "audit_preparation", targetId: prep.id, metadata: { files: Object.keys(files).length - 2, bytes: zip.length, skipped } }, tx);
  });
  return { zip, fileName: `${clean(prep.title).replace(/ /g, "-")}-${generated.toISOString().slice(0, 10)}.zip` };
}

/** What the item uploader should file a new document as, and whether the item takes a linked document. */
export async function itemUploadTargets(items: { id: string; key: string; scope: string; subjectId: string | null }[]) {
  const [cfg, dq] = await Promise.all([getSetting("audit.checklist"), getSetting("dq.checklist")]);
  const out = new Map<string, { upload: { category: string; driverId?: string; vehicleId?: string; dqItemKey?: string }; linked: boolean }>();
  for (const i of items) {
    const base = i.key.split(":")[0];
    if (i.scope === "driver" && base.startsWith("dq_")) {
      const d = dq.find((x) => x.key === base.slice(3));
      if (d && i.subjectId) out.set(i.id, { upload: { category: d.category, driverId: i.subjectId, dqItemKey: d.key }, linked: false });
      continue;
    }
    const c = cfg.items.find((x) => x.key === base);
    if (!c) continue;
    out.set(i.id, { upload: { category: c.categories[0], ...(i.scope === "vehicle" && i.subjectId ? { vehicleId: i.subjectId } : {}) }, linked: c.match === "linked" || i.scope === "org" });
  }
  return out;
}
