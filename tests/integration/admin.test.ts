import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { getAdminOverview, setCustomerSuspended, updatePlan } from "@/server/modules/admin";
import { FEATURE_BY_KEY } from "@/config/features";
import { makeOrgWithOwner, makeStaff } from "./helpers";

async function starter() {
  const { entitlements, ...plan } = await db.subscriptionPlan.findUniqueOrThrow({ where: { key: "starter" }, include: { entitlements: true } });
  return { ...plan, features: entitlements.map((e) => e.key).filter((k) => FEATURE_BY_KEY.has(k)) };
}

describe("administrative permissions and auditing", () => {
  it("super admins can update plan pricing, and the change is audited", async () => {
    const admin = await makeStaff("SUPER_ADMIN");
    const plan = await starter();
    await updatePlan(admin, { ...plan, tagline: plan.tagline ?? undefined, monthlyPriceCents: 3100 });
    expect((await starter()).monthlyPriceCents).toBe(3100);
    const log = await db.auditLog.findFirst({ where: { action: "admin.plan.update", targetId: plan.id, actorId: admin.userId } });
    expect(log).not.toBeNull();
    expect((log!.metadata as { changed: string[] }).changed).toContain("monthlyPriceCents");
    await updatePlan(admin, { ...plan, tagline: plan.tagline ?? undefined, monthlyPriceCents: 2900 });
  });

  it("support agents cannot change plans, services or suspend customers", async () => {
    const agent = await makeStaff("SUPPORT_AGENT");
    const plan = await starter();
    await expect(updatePlan(agent, { ...plan, tagline: undefined })).rejects.toThrow(/permission/i);
    const { org } = await makeOrgWithOwner();
    await expect(setCustomerSuspended(agent, { organizationId: org.id, reason: "testing" }, true)).rejects.toThrow(/permission/i);
    await expect(getAdminOverview(agent)).rejects.toThrow(/permission/i);
  });

  it("the human-delivered services catalogue is discontinued: no service is offered", async () => {
    expect(await db.service.count({ where: { availability: { not: "DISABLED" } } })).toBe(0);
  });

  it("suspension requires a reason and is audited", async () => {
    const admin = await makeStaff("SUPER_ADMIN");
    const { org } = await makeOrgWithOwner();
    await expect(setCustomerSuspended(admin, { organizationId: org.id, reason: "" }, true)).rejects.toThrow();
    await setCustomerSuspended(admin, { organizationId: org.id, reason: "Chargeback investigation" }, true);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).status).toBe("SUSPENDED");
    expect(await db.auditLog.count({ where: { action: "admin.customer.suspend", organizationId: org.id } })).toBe(1);
  });

  it("audit logs are append-only at the database level", async () => {
    const entry = await db.auditLog.create({ data: { action: "test.event" } });
    await expect(db.auditLog.update({ where: { id: entry.id }, data: { action: "tampered" } })).rejects.toThrow();
    await expect(db.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow();
  });

  it("the managed plan is removed (or hidden if it ever had subscribers)", async () => {
    const managed = await db.subscriptionPlan.findUnique({ where: { key: "managed" } });
    expect(managed === null || (!managed.isPurchasable && !managed.isVisible)).toBe(true);
  });

  it("all seeded compliance rules are inactive and pending professional review", async () => {
    const rules = await db.complianceRule.findMany({ include: { currentVersion: true } });
    expect(rules.length).toBeGreaterThanOrEqual(20);
    expect(rules.every((r) => !r.isActive && r.currentVersion?.reviewStatus === "PENDING_PROFESSIONAL_REVIEW")).toBe(true);
  });

  it("plan prices cannot be negative (database constraint)", async () => {
    const plan = await starter();
    await expect(db.subscriptionPlan.update({ where: { id: plan.id }, data: { monthlyPriceCents: -1 } })).rejects.toThrow();
  });
});
