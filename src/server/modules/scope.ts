import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { assertPermission, AuthorizationError, type TenantContext } from "@/server/auth/session";
import { assertEntitlement } from "@/server/modules/billing";
import type { OrgPermission } from "@/server/auth/permissions";

/**
 * Tenant scoping for fleet records. Every query starts from the caller's organization (never a
 * client-supplied org id). Fleet managers can be limited to assigned drivers/vehicles; a driver user
 * sees only their own driver record.
 */
export function driverScope(ctx: TenantContext): Prisma.DriverWhereInput {
  if (!ctx.permissions.has("drivers:read")) {
    if (!ctx.driverId) throw new AuthorizationError();
    return { organizationId: ctx.organizationId, AND: [{ id: ctx.driverId }] };
  }
  // The restriction lives under AND so callers can add `id: x` without overriding it.
  return { organizationId: ctx.organizationId, ...(ctx.scopedDriverIds.length ? { AND: [{ id: { in: [...ctx.scopedDriverIds] } }] } : {}) };
}

export function vehicleScope(ctx: TenantContext): Prisma.VehicleWhereInput {
  assertPermission(ctx, "vehicles:read");
  return { organizationId: ctx.organizationId, ...(ctx.scopedVehicleIds.length ? { AND: [{ id: { in: [...ctx.scopedVehicleIds] } }] } : {}) };
}

/** Documents and tasks follow the same scoping as the driver/vehicle they belong to. */
export function subjectScope(ctx: TenantContext, readPermission: OrgPermission): Prisma.DocumentWhereInput & Prisma.ComplianceTaskWhereInput {
  const base = { organizationId: ctx.organizationId };
  if (!ctx.permissions.has(readPermission)) {
    if (!ctx.driverId) throw new AuthorizationError();
    return { ...base, driverId: ctx.driverId };
  }
  const d = ctx.scopedDriverIds;
  const v = ctx.scopedVehicleIds;
  if (!d.length && !v.length) return base;
  return {
    ...base,
    OR: [
      { driverId: null, vehicleId: null },
      ...(d.length ? [{ driverId: { in: [...d] } }] : [{ driverId: { not: null } }]),
      ...(v.length ? [{ vehicleId: { in: [...v] } }] : [{ vehicleId: { not: null } }]),
    ],
  };
}

export class NotFoundError extends Error {
  constructor(what = "Record") {
    super(`${what} not found.`);
    this.name = "NotFoundError";
  }
}

/** Write guard: permission + a paid plan that includes the feature (read-only accounts can't write). */
export async function assertCanWrite(ctx: TenantContext, permission: OrgPermission, feature: string) {
  assertPermission(ctx, permission);
  return assertEntitlement(ctx.organizationId, feature);
}
