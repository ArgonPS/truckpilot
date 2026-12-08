import "server-only";
import { strToU8, zipSync } from "fflate";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, AuthorizationError, type TenantContext } from "@/server/auth/session";
import { getEntitlements } from "@/server/modules/billing";
import { EXPORTS, exportCsv } from "@/server/modules/reports";
import { getStorage } from "@/server/providers/storage";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { getSetting } from "@/server/settings";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";

export class RetentionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetentionError";
  }
}

const DAY = 86_400_000;
export const EXPORT_MAX_BYTES = 400 * 1024 * 1024;

/** Whole-organization actions need an owner-level permission and no driver/vehicle limits. */
function assertOrgDelete(ctx: TenantContext) {
  assertPermission(ctx, "org:delete");
  if (ctx.scopedDriverIds.length || ctx.scopedVehicleIds.length) throw new AuthorizationError();
}

export async function getRetentionStatus(ctx: TenantContext) {
  assertPermission(ctx, "org:read");
  const [org, ent, policy] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { aiDocumentAssist: true, deletionRequestedAt: true, deletionScheduledFor: true } }),
    getEntitlements(ctx.organizationId),
    getSetting("retention.policy"),
  ]);
  return { ...org, retentionEndsAt: policy.purgeLapsedAccounts ? ent.access.retentionEndsAt : null, policy, access: ent.access };
}

// ── Self-service export ──

/** Everything the organization stores: CSV exports, the company profile and current document files. */
export async function buildOrgExport(ctx: TenantContext) {
  assertOrgDelete(ctx);
  const org = await db.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
    select: { name: true, usdotNumber: true, mcNumber: true, phone: true, addressLine1: true, addressLine2: true, city: true, state: true, postalCode: true, timezone: true, complianceFacts: true, createdAt: true },
  });
  const files: Record<string, Uint8Array> = {};
  for (const kind of EXPORTS) files[`${kind}.csv`] = strToU8(await exportCsv(ctx, kind));
  files["company.json"] = strToU8(JSON.stringify(org, null, 2));
  const docs = await db.document.findMany({
    where: { organizationId: ctx.organizationId, deletedAt: null, status: "ACTIVE" },
    select: { id: true, title: true, currentVersion: { select: { storageKey: true, fileName: true, sizeBytes: true, scanStatus: true } } },
    orderBy: { createdAt: "asc" },
  });
  const storage = getStorage();
  let total = 0;
  const left: string[] = [];
  for (const d of docs) {
    const v = d.currentVersion;
    if (!v || v.scanStatus !== "CLEAN") continue;
    if (total + v.sizeBytes > EXPORT_MAX_BYTES) {
      left.push(`${d.title} (${v.fileName})`);
      continue;
    }
    try {
      const bytes = await storage.get(v.storageKey);
      files[`documents/${d.id.slice(0, 8)}-${v.fileName.replace(/[^A-Za-z0-9._-]+/g, "_")}`] = new Uint8Array(bytes);
      total += bytes.length;
    } catch (err) {
      logger.error("export.file_failed", { err: String(err) });
      left.push(`${d.title} (${v.fileName})`);
    }
  }
  files["README.txt"] = strToU8([
    `${brand.name} data export for ${ctx.organizationName}, ${new Date().toISOString().slice(0, 10)}.`,
    "CSV files hold your tasks, drivers, vehicles, documents list and maintenance records. The documents folder holds the current version of each file.",
    left.length ? `\r\nThese files were not included because of the export size limit; download them from the Documents page:\r\n${left.join("\r\n")}` : "",
  ].join("\r\n"));
  const zip = zipSync(files, { level: 6 });
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "org.data_export", targetType: "organization", targetId: ctx.organizationId, metadata: { bytes: zip.length, documents: docs.length - left.length, omitted: left.length } });
  return { zip, fileName: `truckpilotpro-export-${new Date().toISOString().slice(0, 10)}.zip` };
}

// ── Deletion requests ──

export async function requestOrgDeletion(ctx: TenantContext, confirmName: string) {
  assertOrgDelete(ctx);
  if (confirmName.trim().toLowerCase() !== ctx.organizationName.trim().toLowerCase()) throw new RetentionError("Type the company name exactly to confirm.");
  const policy = await getSetting("retention.policy");
  const at = new Date(Date.now() + policy.deletionGraceDays * DAY);
  await db.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.organizationId }, data: { deletionRequestedAt: new Date(), deletionScheduledFor: at, deletionRequestedById: ctx.userId, retentionNotices: {} } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "org.deletion_requested", targetType: "organization", targetId: ctx.organizationId, metadata: { scheduledFor: at.toISOString() } }, tx);
  });
  return at;
}

export async function cancelOrgDeletion(ctx: TenantContext) {
  assertOrgDelete(ctx);
  await db.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.organizationId }, data: { deletionRequestedAt: null, deletionScheduledFor: null, deletionRequestedById: null, retentionNotices: {} } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "org.deletion_canceled", targetType: "organization", targetId: ctx.organizationId }, tx);
  });
}

// ── Automated jobs ──

/** Which notice (days before) is due today, given those already sent for this deletion date. */
export function dueNotice(deleteOn: Date, noticeDays: number[], sent: number[], now: Date) {
  const daysLeft = Math.ceil((deleteOn.getTime() - now.getTime()) / DAY);
  const due = [...noticeDays].sort((a, b) => a - b).find((d) => daysLeft <= d && !sent.includes(d));
  return due ?? null;
}

async function ownerRecipients(orgId: string) {
  const owners = await db.organizationMember.findMany({ where: { organizationId: orgId, status: "ACTIVE", role: { key: "org.owner" } }, select: { user: { select: { email: true, name: true } } } });
  return owners.map((o) => o.user).filter((u): u is { email: string; name: string } => !!u);
}

/** Permanently deletes an organization's records and files. Billing records and audit logs are kept. */
export async function purgeOrganization(orgId: string, reason: "requested" | "retention_expired") {
  const recipients = await ownerRecipients(orgId);
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true } });
  const versions = await db.documentVersion.findMany({ where: { organizationId: orgId }, select: { storageKey: true } });
  const storage = getStorage();
  let fileErrors = 0;
  for (const v of versions) await storage.delete(v.storageKey).catch(() => { fileErrors++; });
  await db.$transaction(async (tx) => {
    const where = { organizationId: orgId };
    await tx.auditItem.deleteMany({ where });
    await tx.auditPreparation.deleteMany({ where });
    await tx.complianceTask.deleteMany({ where });
    await tx.document.updateMany({ where, data: { currentVersionId: null } });
    await tx.documentReview.deleteMany({ where });
    await tx.documentVersion.deleteMany({ where });
    await tx.document.deleteMany({ where });
    await tx.driverVehicleAssignment.deleteMany({ where });
    await tx.inspectionRecord.deleteMany({ where });
    await tx.maintenanceRecord.deleteMany({ where });
    await tx.organizationMember.updateMany({ where, data: { driverId: null } });
    await tx.driver.deleteMany({ where });
    await tx.vehicle.deleteMany({ where });
    await tx.carrierProfile.deleteMany({ where });
    await tx.courseAssignment.deleteMany({ where });
    await tx.quizAttempt.deleteMany({ where });
    await tx.courseProgress.deleteMany({ where });
    await tx.certificate.deleteMany({ where });
    await tx.notification.deleteMany({ where });
    await tx.aiSupportMessage.deleteMany({ where });
    await tx.supportMessage.deleteMany({ where });
    await tx.supportTicket.deleteMany({ where });
    await tx.onboardingResponse.deleteMany({ where });
    await tx.specialistAssignment.deleteMany({ where });
    await tx.organizationMember.deleteMany({ where });
    await tx.organization.update({
      where: { id: orgId },
      data: {
        name: "Deleted organization", slug: `deleted-${orgId}`, usdotNumber: null, mcNumber: null, phone: null, addressLine1: null, addressLine2: null,
        city: null, state: null, postalCode: null, complianceFacts: {}, onboardingState: {}, aiDocumentAssist: false,
        status: "CANCELLED", deletedAt: new Date(), dataPurgedAt: new Date(), deletionScheduledFor: null,
      },
    });
    await writeAuditLog({ organizationId: orgId, action: "org.data_purged", targetType: "organization", targetId: orgId, metadata: { reason, files: versions.length, fileErrors } }, tx);
  }, { timeout: 120_000 });
  for (const r of recipients) {
    await sendTemplatedEmail("data_deletion_completed", r.email, { name: r.name, organizationName: org.name }, { idempotencyKey: `purged:${orgId}` }).catch(() => undefined);
  }
}

type Notices = { target?: string; sent?: number[]; lastSentAt?: string };

async function maybeNotify(orgId: string, deleteOn: Date, reasonText: string, noticeDays: number[], now: Date) {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, retentionNotices: true } });
  const target = deleteOn.toISOString().slice(0, 10);
  const prev = (org.retentionNotices ?? {}) as Notices;
  const sent = prev.target === target ? prev.sent ?? [] : [];
  const due = dueNotice(deleteOn, noticeDays, sent, now);
  if (due === null) return false;
  for (const r of await ownerRecipients(orgId)) {
    await sendTemplatedEmail("data_deletion_notice", r.email, { name: r.name, organizationName: org.name, deleteOn: target, reason: reasonText, dataUrl: `${brand.url}/app/settings/data` }, { idempotencyKey: `deletion-notice:${orgId}:${target}:${due}` }).catch((err) => logger.error("retention.notice_failed", { err: String(err) }));
  }
  // Mark every threshold already passed so a late run doesn't send several emails at once.
  const daysLeft = Math.ceil((deleteOn.getTime() - now.getTime()) / DAY);
  const nowSent = [...new Set([...sent, ...noticeDays.filter((d) => daysLeft <= d)])];
  await db.organization.update({ where: { id: orgId }, data: { retentionNotices: { target, sent: nowSent, lastSentAt: now.toISOString() } } });
  return true;
}

/**
 * Daily job: (1) purge documents deleted more than deletedDocumentDays ago, (2) send notices and run
 * requested deletions, (3) send notices and purge ended subscriptions past read-only retention.
 * A deletion only runs once the final notice has had time to arrive.
 */
export async function runRetention(now = new Date()) {
  const policy = await getSetting("retention.policy");
  const out = { documentsPurged: 0, notices: 0, orgsPurged: 0 };

  const cutoff = new Date(now.getTime() - policy.deletedDocumentDays * DAY);
  const oldDocs = await db.document.findMany({ where: { deletedAt: { lt: cutoff } }, select: { id: true, organizationId: true, versions: { select: { storageKey: true } } }, take: 500 });
  const storage = getStorage();
  for (const d of oldDocs) {
    for (const v of d.versions) await storage.delete(v.storageKey).catch(() => undefined);
    await db.$transaction(async (tx) => {
      await tx.document.update({ where: { id: d.id }, data: { currentVersionId: null } });
      await tx.documentVersion.deleteMany({ where: { documentId: d.id } });
      await tx.document.delete({ where: { id: d.id } });
      await writeAuditLog({ organizationId: d.organizationId, action: "document.purged", targetType: "document", targetId: d.id }, tx);
    });
    out.documentsPurged++;
  }

  const lastNoticeDays = policy.noticeDaysBefore.length ? Math.min(...policy.noticeDaysBefore) : 0;
  const requested = await db.organization.findMany({ where: { deletionScheduledFor: { not: null }, dataPurgedAt: null }, select: { id: true, deletionScheduledFor: true } });
  for (const o of requested) {
    const at = o.deletionScheduledFor!;
    if (await maybeNotify(o.id, at, "You asked us to delete your company's data.", policy.noticeDaysBefore, now)) out.notices++;
    if (at <= now) {
      await purgeOrganization(o.id, "requested");
      out.orgsPurged++;
    }
  }

  if (policy.purgeLapsedAccounts) {
    const lapsed = await db.organization.findMany({
      where: { dataPurgedAt: null, deletionScheduledFor: null, subscriptions: { some: { activatedAt: { not: null } }, none: { status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } } } },
      select: { id: true },
      take: 500,
    });
    for (const o of lapsed) {
      const ent = await getEntitlements(o.id);
      const at = ent.access.retentionEndsAt;
      if (!at || ent.access.canWrite) continue;
      if (await maybeNotify(o.id, at, "Your TruckPilot Pro subscription has ended and the read-only period is ending.", policy.noticeDaysBefore, now)) out.notices++;
      // Purge only once the last notice has had its full window, even if it went out late.
      const notices = (await db.organization.findUniqueOrThrow({ where: { id: o.id }, select: { retentionNotices: true } })).retentionNotices as Notices;
      const lastSent = notices?.target === at.toISOString().slice(0, 10) && notices.lastSentAt ? new Date(notices.lastSentAt) : null;
      const noticed = lastNoticeDays === 0 || (lastSent !== null && now.getTime() - lastSent.getTime() >= lastNoticeDays * DAY - 3_600_000);
      if (at <= now && noticed) {
        await purgeOrganization(o.id, "retention_expired");
        out.orgsPurged++;
      }
    }
  }
  return out;
}
