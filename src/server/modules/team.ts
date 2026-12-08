import "server-only";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, AuthorizationError, type TenantContext } from "@/server/auth/session";
import { DEFAULT_ROLE_GRANTS, ORG_PERMISSIONS, type OrgPermission } from "@/server/auth/permissions";
import { NotFoundError } from "@/server/modules/scope";

export class TeamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeamError";
  }
}

/**
 * Extra permissions an owner can grant a fleet manager. Owner-only powers (billing changes, managing
 * members, deleting data) are never grantable.
 */
export const GRANTABLE_PERMISSIONS = ["billing:read", "org:update"] as const satisfies readonly OrgPermission[];
const EDITABLE_ROLES = ["org.owner", "org.fleet_manager", "org.driver"] as const;

export function roleGrants(roleKey: string): readonly string[] {
  return (DEFAULT_ROLE_GRANTS as Record<string, { permissions: readonly string[] }>)[roleKey]?.permissions ?? [];
}

export async function getMemberForEdit(ctx: TenantContext, memberId: string) {
  assertPermission(ctx, "members:manage");
  const [m, drivers, vehicles] = await Promise.all([
    db.organizationMember.findFirst({ where: { id: memberId, organizationId: ctx.organizationId, status: { not: "REVOKED" } }, include: { user: { select: { name: true, email: true } }, role: { select: { key: true, name: true } } } }),
    db.driver.findMany({ where: { organizationId: ctx.organizationId, status: { not: "ARCHIVED" } }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    db.vehicle.findMany({ where: { organizationId: ctx.organizationId, status: { not: "ARCHIVED" } }, select: { id: true, unitNumber: true, vin: true, type: true }, orderBy: { unitNumber: "asc" } }),
  ]);
  if (!m) throw new NotFoundError("Member");
  return { member: m, drivers, vehicles };
}

const ids = z.array(z.string().uuid()).max(2000).default([]);
export const memberUpdateSchema = z.object({
  roleKey: z.enum(EDITABLE_ROLES),
  extraPermissions: z.array(z.enum(GRANTABLE_PERMISSIONS)).default([]),
  scopedDriverIds: ids,
  scopedVehicleIds: ids,
});

/** Changes a member's role, extra grants and (fleet managers) the drivers/vehicles they can see. */
export async function updateMemberAccess(ctx: TenantContext, memberId: string, input: z.input<typeof memberUpdateSchema>) {
  assertPermission(ctx, "members:manage");
  const d = memberUpdateSchema.parse(input);
  const m = await db.organizationMember.findFirst({ where: { id: memberId, organizationId: ctx.organizationId, status: { not: "REVOKED" } }, include: { role: true } });
  if (!m) throw new NotFoundError("Member");
  if (m.id === ctx.memberId && d.roleKey !== m.role.key) throw new TeamError("You can't change your own role.");
  if ((d.roleKey === "org.owner" || m.role.key === "org.owner") && ctx.roleKey !== "org.owner") throw new AuthorizationError("Only owners can change owner access.");
  if (m.role.key === "org.owner" && d.roleKey !== "org.owner") {
    const owners = await db.organizationMember.count({ where: { organizationId: ctx.organizationId, status: "ACTIVE", role: { key: "org.owner" } } });
    if (owners <= 1) throw new TeamError("An organization must keep at least one owner.");
  }
  if (d.roleKey === "org.driver" && !m.driverId) throw new TeamError("Link this person to a driver record before making them a driver user.");
  const isManager = d.roleKey === "org.fleet_manager";
  const drivers = isManager ? [...new Set(d.scopedDriverIds)] : [];
  const vehicles = isManager ? [...new Set(d.scopedVehicleIds)] : [];
  if (drivers.length && (await db.driver.count({ where: { organizationId: ctx.organizationId, id: { in: drivers } } })) !== drivers.length) throw new NotFoundError("Driver");
  if (vehicles.length && (await db.vehicle.count({ where: { organizationId: ctx.organizationId, id: { in: vehicles } } })) !== vehicles.length) throw new NotFoundError("Vehicle");
  const grants = roleGrants(d.roleKey);
  const extras = isManager ? d.extraPermissions.filter((p) => !grants.includes(p) && p in ORG_PERMISSIONS) : [];
  const role = await db.role.findUniqueOrThrow({ where: { key: d.roleKey } });
  await db.$transaction(async (tx) => {
    await tx.organizationMember.update({ where: { id: m.id }, data: { roleId: role.id, extraPermissions: extras, scopedDriverIds: drivers, scopedVehicleIds: vehicles } });
    await writeAuditLog({
      actorId: ctx.userId, organizationId: ctx.organizationId, action: "member.update_access", targetType: "organization_member", targetId: m.id,
      metadata: { before: { role: m.role.key, extra: m.extraPermissions, drivers: m.scopedDriverIds.length, vehicles: m.scopedVehicleIds.length }, after: { role: d.roleKey, extra: extras, drivers: drivers.length, vehicles: vehicles.length } },
    }, tx);
  });
}
