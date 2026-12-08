import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_GRANTS, ORG_PERMISSIONS, PLATFORM_PERMISSIONS, resolveOrgPermissions } from "@/server/auth/permissions";

describe("permission model", () => {
  it("fleet managers cannot access billing by default", () => {
    const p = DEFAULT_ROLE_GRANTS["org.fleet_manager"].permissions;
    expect(p).not.toContain("billing:read");
    expect(p).not.toContain("billing:manage");
    expect(p).not.toContain("members:manage");
  });

  it("explicit grants add billing access to a fleet manager", () => {
    const set = resolveOrgPermissions(DEFAULT_ROLE_GRANTS["org.fleet_manager"].permissions, ["billing:read"]);
    expect(set.has("billing:read")).toBe(true);
  });

  it("explicit grants can never add platform permissions", () => {
    const set = resolveOrgPermissions([], ["admin:access", "admin:plans:manage", "drivers:read"]);
    expect([...set]).toEqual(["drivers:read"]);
  });

  it("drivers have a minimal permission set", () => {
    expect(DEFAULT_ROLE_GRANTS["org.driver"].permissions.sort()).toEqual(["documents:write", "self:update", "support:use", "tasks:read", "training:access"].sort());
  });

  it("owners hold every org permission and no platform permission", () => {
    const owner = DEFAULT_ROLE_GRANTS["org.owner"].permissions;
    expect(owner.length).toBe(Object.keys(ORG_PERMISSIONS).length);
    expect(owner.some((p) => p in PLATFORM_PERMISSIONS)).toBe(false);
  });

  it("support agents cannot manage plans, refunds or rules", () => {
    const p = DEFAULT_ROLE_GRANTS["platform.support_agent"].permissions;
    for (const forbidden of ["admin:plans:manage", "admin:billing:refund", "admin:rules:manage", "admin:staff:manage"]) expect(p).not.toContain(forbidden);
  });
});
