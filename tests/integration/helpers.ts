import { randomUUID } from "node:crypto";
import { db } from "@/server/db/client";
import { createOrganizationForUser } from "@/server/modules/organizations";
import { loadStaffPermissions, loadTenantContext, type StaffContext, type TenantContext } from "@/server/auth/session";

export async function makeUser(opts: { platformRole?: "NONE" | "SUPPORT_AGENT" | "COMPLIANCE_SPECIALIST" | "SUPER_ADMIN" } = {}) {
  const id = randomUUID().slice(0, 8);
  return db.user.create({ data: { name: `Test ${id}`, email: `t-${id}@example.com`, emailVerified: true, platformRole: opts.platformRole ?? "NONE" } });
}

export async function makeOrgWithOwner(name = "Test Carrier") {
  const owner = await makeUser();
  const org = await createOrganizationForUser(owner.id, { name });
  const ctx = (await loadTenantContext(owner.id, org.id)) as TenantContext;
  return { owner, org, ctx };
}

export async function addMember(organizationId: string, roleKey: "org.fleet_manager" | "org.driver" | "org.owner", extraPermissions: string[] = []) {
  const user = await makeUser();
  const role = await db.role.findUniqueOrThrow({ where: { key: roleKey } });
  await db.organizationMember.create({ data: { organizationId, userId: user.id, roleId: role.id, extraPermissions } });
  return { user, ctx: (await loadTenantContext(user.id, organizationId)) as TenantContext };
}

export async function makeStaff(platformRole: "SUPPORT_AGENT" | "COMPLIANCE_SPECIALIST" | "SUPER_ADMIN"): Promise<StaffContext> {
  const user = await makeUser({ platformRole });
  return { userId: user.id, name: user.name, platformRole, permissions: await loadStaffPermissions(platformRole) };
}

/** Gives an organization a paid, current subscription (synthetic; no payment provider involved). */
export async function subscribe(organizationId: string, planKey: "starter" | "professional" = "professional", over: Partial<{ status: "ACTIVE" | "PAST_DUE" | "CANCELED"; lastPaymentFailedAt: Date; currentPeriodEnd: Date; canceledAt: Date }> = {}) {
  const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { key: planKey } });
  return db.subscription.create({
    data: {
      organizationId, planId: plan.id, status: over.status ?? "ACTIVE", unitPriceCents: plan.monthlyPriceCents, activatedAt: new Date(Date.now() - 20 * 86_400_000),
      currentPeriodStart: new Date(Date.now() - 10 * 86_400_000), currentPeriodEnd: over.currentPeriodEnd ?? new Date(Date.now() + 20 * 86_400_000),
      lastPaymentFailedAt: over.lastPaymentFailedAt, canceledAt: over.canceledAt,
    },
  });
}

export const daysFromToday = (n: number) => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z").getTime() + n * 86_400_000;
export const isoIn = (n: number) => new Date(daysFromToday(n)).toISOString().slice(0, 10);
