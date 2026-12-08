import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, type TenantContext } from "@/server/auth/session";
import { lookupCarrier } from "@/server/modules/carriers";
import { assertEntitlement } from "@/server/modules/billing";
import type { CarrierRecord } from "@/server/providers/fmcsa";

/** Fields we compare between the stored profile and a fresh public record. */
const COMPARABLE = [
  ["legalName", "Legal name"], ["dbaName", "DBA name"], ["mcNumber", "MC number"], ["operatingAuthorityStatus", "Operating authority"],
  ["powerUnits", "Power units"], ["driverCount", "Drivers"], ["safetyRating", "Safety rating"],
] as const;
type ProfileField = (typeof COMPARABLE)[number][0];

function publicValue(rec: CarrierRecord, field: ProfileField): string | number | null {
  switch (field) {
    case "driverCount": return rec.drivers;
    default: return rec[field as Exclude<ProfileField, "driverCount">] as string | number | null;
  }
}

export interface ProfileChange { field: ProfileField; label: string; current: string | number | null; public: string | number | null; currentSource: string | null }

/**
 * DOT monitoring (paid feature): fetch the latest public record and report differences.
 * Nothing is overwritten here: differences are stored on the snapshot and shown for review.
 */
export async function checkPublicRecord(ctx: TenantContext) {
  assertPermission(ctx, "org:update");
  await assertEntitlement(ctx.organizationId, "feature.dot_monitoring");
  const profile = await db.carrierProfile.findUnique({ where: { organizationId: ctx.organizationId } });
  const usdot = profile?.usdotNumber ?? (await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } })).usdotNumber;
  if (!usdot) return { status: "no_usdot" as const };
  const result = await lookupCarrier(usdot, { bypassCache: true });
  if (result.status !== "found") return { status: result.status, reason: result.status === "unavailable" ? result.reason : undefined };
  const provenance = (profile?.fieldProvenance as Record<string, string> | undefined) ?? {};
  const changes: ProfileChange[] = [];
  for (const [field, label] of COMPARABLE) {
    const pub = publicValue(result.record, field);
    const cur = (profile?.[field] ?? null) as string | number | null;
    if (pub !== null && pub !== cur) changes.push({ field, label, current: cur, public: pub, currentSource: provenance[field] ?? null });
  }
  const snap = await db.carrierDataSnapshot.findFirst({ where: { usdotNumber: usdot, provider: result.source }, orderBy: { retrievedAt: "desc" } });
  if (snap) {
    await db.carrierDataSnapshot.update({ where: { id: snap.id }, data: { carrierProfileId: profile?.id ?? null, changesDetected: changes as unknown as Prisma.InputJsonValue } });
  }
  await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "carrier.public_record_checked", targetType: "carrier_profile", targetId: profile?.id, metadata: { changes: changes.length, source: result.source } });
  return { status: "found" as const, snapshotId: snap?.id ?? null, changes, source: result.sourceLabel, retrievedAt: result.retrievedAt, isTestData: result.isTestData };
}

/** Applies selected public-record values after the customer reviewed them. Audited, never silent. */
export async function applyPublicValues(ctx: TenantContext, snapshotId: string, fields: string[]) {
  assertPermission(ctx, "org:update");
  await assertEntitlement(ctx.organizationId, "feature.dot_monitoring");
  const profile = await db.carrierProfile.findUnique({ where: { organizationId: ctx.organizationId } });
  if (!profile) throw new Error("No company profile");
  const snap = await db.carrierDataSnapshot.findUnique({ where: { id: snapshotId } });
  if (!snap || snap.carrierProfileId !== profile.id) throw new Error("Snapshot not found");
  const rec = snap.normalized as unknown as CarrierRecord;
  const allowed = new Set(COMPARABLE.map(([f]) => f as string));
  const data: Record<string, unknown> = {};
  const provenance = { ...((profile.fieldProvenance as Record<string, string>) ?? {}) };
  const before: Record<string, unknown> = {};
  for (const f of fields) {
    if (!allowed.has(f)) continue;
    const v = publicValue(rec, f as ProfileField);
    if (v === null) continue;
    before[f] = profile[f as ProfileField];
    data[f] = v;
    provenance[f] = "PUBLIC_RECORD";
  }
  if (!Object.keys(data).length) return profile;
  return db.$transaction(async (tx) => {
    const updated = await tx.carrierProfile.update({
      where: { id: profile.id },
      data: { ...(data as Prisma.CarrierProfileUpdateInput), fieldProvenance: provenance as Prisma.InputJsonValue, lastSyncedAt: snap.retrievedAt, lastSyncSource: snap.provider },
    });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "carrier.public_values_applied", targetType: "carrier_profile", targetId: profile.id, metadata: { fields: Object.keys(data), before: before as Prisma.InputJsonValue } }, tx);
    return updated;
  });
}
