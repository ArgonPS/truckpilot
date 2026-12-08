import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { loadTenantContext } from "@/server/auth/session";
import { inviteMember, listMembers, revokeMember, updateOrganizationProfile, getOrganizationOverview } from "@/server/modules/organizations";
import { addMember, makeOrgWithOwner } from "./helpers";

describe("tenant isolation and organization permissions", () => {
  it("a user only ever resolves to organizations they belong to", async () => {
    const a = await makeOrgWithOwner("Carrier A");
    const b = await makeOrgWithOwner("Carrier B");
    // Asking for org B while belonging only to org A falls back to A, never B.
    const ctx = await loadTenantContext(a.owner.id, b.org.id);
    expect(ctx?.organizationId).toBe(a.org.id);
  });

  it("a user with no membership has no tenant context", async () => {
    const a = await makeOrgWithOwner();
    const outsider = await db.user.create({ data: { name: "Outsider", email: `out-${Date.now()}@example.com`, emailVerified: true } });
    expect(await loadTenantContext(outsider.id, a.org.id)).toBeNull();
  });

  it("cannot revoke a member of another organization", async () => {
    const a = await makeOrgWithOwner();
    const b = await makeOrgWithOwner();
    const bMember = await addMember(b.org.id, "org.fleet_manager");
    await expect(revokeMember(a.ctx, bMember.ctx.memberId)).rejects.toThrow(/not found/i);
    const still = await db.organizationMember.findUniqueOrThrow({ where: { id: bMember.ctx.memberId } });
    expect(still.status).toBe("ACTIVE");
  });

  it("overview data only includes the caller's organization", async () => {
    const a = await makeOrgWithOwner();
    const b = await makeOrgWithOwner();
    await db.driver.create({ data: { organizationId: b.org.id, firstName: "Other", lastName: "Driver" } });
    const overview = await getOrganizationOverview(a.ctx);
    expect(overview.activeDrivers).toBe(0);
    expect(overview.org.id).toBe(a.org.id);
  });

  it("listMembers never returns members of other organizations", async () => {
    const a = await makeOrgWithOwner();
    const b = await makeOrgWithOwner();
    await addMember(b.org.id, "org.driver");
    const members = await listMembers(a.ctx);
    expect(members.every((m) => m.organizationId === a.org.id)).toBe(true);
  });

  it("suspended organizations do not resolve a tenant context", async () => {
    const a = await makeOrgWithOwner();
    await db.organization.update({ where: { id: a.org.id }, data: { status: "SUSPENDED" } });
    expect(await loadTenantContext(a.owner.id, a.org.id)).toBeNull();
  });

  it("revoked members lose access immediately", async () => {
    const a = await makeOrgWithOwner();
    const fm = await addMember(a.org.id, "org.fleet_manager");
    await revokeMember(a.ctx, fm.ctx.memberId);
    expect(await loadTenantContext(fm.user.id, a.org.id)).toBeNull();
  });
});

describe("role permissions", () => {
  it("fleet managers cannot edit the company profile or invite members", async () => {
    const a = await makeOrgWithOwner();
    const fm = await addMember(a.org.id, "org.fleet_manager");
    await expect(updateOrganizationProfile(fm.ctx, { name: "Hijacked" })).rejects.toThrow(/permission/i);
    await expect(inviteMember(fm.ctx, { email: "x@example.com", roleKey: "org.driver" })).rejects.toThrow(/permission/i);
  });

  it("fleet managers have no billing access unless explicitly granted", async () => {
    const a = await makeOrgWithOwner();
    const fm = await addMember(a.org.id, "org.fleet_manager");
    expect(fm.ctx.permissions.has("billing:read")).toBe(false);
    const fmBilling = await addMember(a.org.id, "org.fleet_manager", ["billing:read"]);
    expect(fmBilling.ctx.permissions.has("billing:read")).toBe(true);
    expect(fmBilling.ctx.permissions.has("billing:manage")).toBe(false);
  });

  it("drivers cannot read team members", async () => {
    const a = await makeOrgWithOwner();
    const d = await addMember(a.org.id, "org.driver");
    await expect(listMembers(d.ctx)).rejects.toThrow(/permission/i);
  });

  it("an organization must keep at least one owner", async () => {
    const a = await makeOrgWithOwner();
    const second = await addMember(a.org.id, "org.owner");
    await expect(revokeMember(second.ctx, a.ctx.memberId)).resolves.toBeUndefined();
    const fresh = await makeOrgWithOwner();
    const fm = await addMember(fresh.org.id, "org.fleet_manager");
    await revokeMember(fresh.ctx, fm.ctx.memberId);
    await expect(revokeMember(fresh.ctx, fresh.ctx.memberId)).rejects.toThrow(/yourself/i);
  });

  it("invitations are only accepted by the invited email", async () => {
    const { acceptInvite } = await import("@/server/modules/organizations");
    const a = await makeOrgWithOwner();
    const inviteeEmail = `invitee-${Date.now()}@example.com`;
    await inviteMember(a.ctx, { email: inviteeEmail, roleKey: "org.driver" });
    const { getDevOutbox } = await import("@/server/providers/email");
    const mail = getDevOutbox().findLast((m) => m.to === inviteeEmail);
    const token = mail!.text.match(/invite\/([A-Za-z0-9_-]+)/)![1];
    const wrong = await db.user.create({ data: { name: "Wrong", email: `wrong-${Date.now()}@example.com`, emailVerified: true } });
    await expect(acceptInvite(wrong.id, wrong.email, token)).rejects.toThrow(/different email/i);
    const right = await db.user.create({ data: { name: "Right", email: inviteeEmail, emailVerified: true } });
    const m = await acceptInvite(right.id, right.email, token);
    expect(m.status).toBe("ACTIVE");
    await expect(acceptInvite(right.id, right.email, token)).rejects.toThrow(/invalid|expired/i);
  });
});
