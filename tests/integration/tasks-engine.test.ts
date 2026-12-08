import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { syncOrganizationTasks } from "@/server/compliance/engine";
import { createDriver, createVehicle, updateDriver, addMaintenance, setDriverStatus } from "@/server/modules/fleet";
import { completeTask, createCustomTask, deleteCustomTask, listTasks, setTaskStatus, TaskError } from "@/server/modules/tasks";
import { approveVersion, createRuleVersion, previewVersion, RuleWorkflowError, setRuleActive, submitVersionForReview } from "@/server/modules/rules-admin";
import { EntitlementError } from "@/server/modules/billing";
import { addMember, isoIn, makeOrgWithOwner, makeStaff, subscribe } from "./helpers";

const uid = () => Math.random().toString(36).slice(2, 8);
const recordTasks = (orgId: string) => db.complianceTask.findMany({ where: { organizationId: orgId, source: "record" }, orderBy: { createdAt: "asc" } });

describe("task generation from customer records", () => {
  it("creates reminders from driver and vehicle dates and replaces them when a date changes", async () => {
    const t = await makeOrgWithOwner(`Records ${uid()}`);
    await subscribe(t.org.id);
    const driver = await createDriver(t.ctx, { firstName: "Dana", lastName: "Doe", licenseExpiresOn: isoIn(200), medicalCertExpiresOn: isoIn(40) });
    await createVehicle(t.ctx, { type: "TRACTOR", unitNumber: "7", registrationExpiresOn: isoIn(90) });
    let tasks = await recordTasks(t.org.id);
    expect(tasks.map((x) => x.sourceRef).sort()).toEqual(["driver.licenseExpiresOn", "driver.medicalCertExpiresOn", "vehicle.registrationExpiresOn"]);
    expect(tasks.every((x) => x.status === "NOT_STARTED")).toBe(true);

    await updateDriver(t.ctx, driver.id, { firstName: "Dana", lastName: "Doe", licenseExpiresOn: isoIn(200), medicalCertExpiresOn: isoIn(400) });
    tasks = await recordTasks(t.org.id);
    const med = tasks.filter((x) => x.sourceRef === "driver.medicalCertExpiresOn");
    expect(med).toHaveLength(2);
    expect(med.find((x) => x.dueOn!.toISOString().startsWith(isoIn(40)))!.status).toBe("NOT_APPLICABLE");
    expect(med.find((x) => x.dueOn!.toISOString().startsWith(isoIn(400)))!.status).toBe("NOT_STARTED");

    // Idempotent: re-running changes nothing.
    expect(await syncOrganizationTasks(t.org.id)).toEqual({ created: 0, closed: 0, overdue: 0 });
  });

  it("marks past-due record tasks overdue and closes tasks for inactive drivers", async () => {
    const t = await makeOrgWithOwner(`Overdue ${uid()}`);
    await subscribe(t.org.id);
    const d = await createDriver(t.ctx, { firstName: "Old", lastName: "Card", medicalCertExpiresOn: isoIn(-5) });
    const [task] = await recordTasks(t.org.id);
    expect(task.status).toBe("OVERDUE");
    await setDriverStatus(t.ctx, d.id, "INACTIVE");
    expect((await db.complianceTask.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("NOT_APPLICABLE");
  });

  it("creates reminders from maintenance next-due dates", async () => {
    const t = await makeOrgWithOwner(`Maint ${uid()}`);
    await subscribe(t.org.id);
    const v = await createVehicle(t.ctx, { type: "TRACTOR", unitNumber: "M1" });
    await addMaintenance(t.ctx, v.id, { performedOn: isoIn(-1), category: "oil", description: "Oil change", nextDueOn: isoIn(80), costDollars: "120.50" });
    const rec = await db.maintenanceRecord.findFirstOrThrow({ where: { vehicleId: v.id } });
    expect(rec.costCents).toBe(12050);
    expect((await recordTasks(t.org.id)).map((x) => x.sourceRef)).toEqual(["maintenance.nextDueOn"]);
  });
});

describe("completing tasks", () => {
  it("completing a renewal with a new date updates the record and schedules the next reminder", async () => {
    const t = await makeOrgWithOwner(`Complete ${uid()}`);
    await subscribe(t.org.id);
    const d = await createDriver(t.ctx, { firstName: "Renew", lastName: "Me", medicalCertExpiresOn: isoIn(10) });
    const [task] = await recordTasks(t.org.id);
    await completeTask(t.ctx, task.id, { note: "Renewed at clinic", anchorDate: isoIn(700) });
    expect((await db.driver.findUniqueOrThrow({ where: { id: d.id } })).medicalCertExpiresOn!.toISOString().slice(0, 10)).toBe(isoIn(700));
    const all = await recordTasks(t.org.id);
    expect(all.find((x) => x.id === task.id)!.status).toBe("COMPLETED");
    expect(all.find((x) => x.id !== task.id && x.status === "NOT_STARTED")!.dueOn!.toISOString().slice(0, 10)).toBe(isoIn(700));
    expect(await db.auditLog.count({ where: { organizationId: t.org.id, action: "task.complete", targetId: task.id } })).toBe(1);
  });

  it("custom repeating tasks create the next occurrence when completed; not-applicable needs a reason", async () => {
    const t = await makeOrgWithOwner(`Custom ${uid()}`);
    await subscribe(t.org.id);
    const task = await createCustomTask(t.ctx, { title: "File quarterly fuel tax", dueOn: isoIn(20), repeat: "quarterly" });
    await completeTask(t.ctx, task.id, {});
    const series = await db.complianceTask.findMany({ where: { organizationId: t.org.id, source: "custom" }, orderBy: { dueOn: "asc" } });
    expect(series).toHaveLength(2);
    expect(series[1].status).toBe("NOT_STARTED");
    await expect(setTaskStatus(t.ctx, series[1].id, "NOT_APPLICABLE", "")).rejects.toBeInstanceOf(TaskError);
    await setTaskStatus(t.ctx, series[1].id, "NOT_APPLICABLE", "We sold the truck");
    await expect(createCustomTask(t.ctx, { title: "Bad", repeat: "monthly" })).rejects.toThrow();
    await deleteCustomTask(t.ctx, series[1].id);
    expect(await db.complianceTask.count({ where: { organizationId: t.org.id, source: "custom" } })).toBe(1);
  });

  it("requires a paid plan and tasks:write to change tasks, and keeps reads in read-only mode", async () => {
    const t = await makeOrgWithOwner(`NoPlan ${uid()}`);
    await expect(createCustomTask(t.ctx, { title: "Anything" })).rejects.toBeInstanceOf(EntitlementError);
    await expect(createDriver(t.ctx, { firstName: "A", lastName: "B" })).rejects.toBeInstanceOf(EntitlementError);
    expect(await listTasks(t.ctx)).toEqual([]);
    await subscribe(t.org.id);
    const task = await createCustomTask(t.ctx, { title: "Owner task" });
    const driverUser = await addMember(t.org.id, "org.driver");
    await expect(completeTask(driverUser.ctx, task.id, {})).rejects.toThrow();
  });
});

describe("rule workflow and rule-generated tasks", () => {
  const created: string[] = [];
  afterAll(async () => {
    // Rules are global: remove the test rule so other test files only see the seeded catalogue.
    await db.complianceTask.deleteMany({ where: { ruleId: { in: created } } });
    await db.complianceRule.updateMany({ where: { id: { in: created } }, data: { isActive: false, currentVersionId: null } });
    await db.complianceRule.deleteMany({ where: { id: { in: created } } });
  });

  it("only approved and activated rules generate tasks; unknown facts never become violations", async () => {
    const admin = await makeStaff("SUPER_ADMIN");
    const agent = await makeStaff("SUPPORT_AGENT");
    const category = await db.complianceCategory.findFirstOrThrow();
    const rule = await db.complianceRule.create({ data: { key: `TEST-${uid().toUpperCase()}`, categoryId: category.id, isActive: false } });
    created.push(rule.id);
    const v = await createRuleVersion(admin, rule.id, {
      title: "Test interstate item", description: "A test rule used only by automated tests.", subjectType: "ORGANIZATION",
      applicability: JSON.stringify({ fact: "operation.interstate", op: "eq", value: true }), deadlineLogic: JSON.stringify({ type: "none" }),
      reminderScheduleDays: "30, 7", sourceCitation: "Test citation", effectiveDate: "2026-01-01", changeNote: "Initial",
    });
    expect(v.reviewStatus).toBe("DRAFT");
    await expect(setRuleActive(admin, rule.id, true, rule.key)).rejects.toBeInstanceOf(RuleWorkflowError);
    await submitVersionForReview(admin, v.id);
    await expect(approveVersion(agent, v.id, { reviewedByName: "Pat Reviewer", reviewerCredentials: "Test", attest: "on" })).rejects.toThrow();
    await expect(approveVersion(admin, v.id, { reviewedByName: "Pat Reviewer", reviewerCredentials: "Test" } as never)).rejects.toThrow();
    await approveVersion(admin, v.id, { reviewedByName: "Pat Reviewer", reviewerCredentials: "Test reviewer", attest: "on" });
    await expect(setRuleActive(admin, rule.id, true, "wrong")).rejects.toBeInstanceOf(RuleWorkflowError);

    const unknown = await makeOrgWithOwner(`Unknown ${uid()}`);
    const yes = await makeOrgWithOwner(`Yes ${uid()}`);
    const no = await makeOrgWithOwner(`No ${uid()}`);
    await db.organization.update({ where: { id: yes.org.id }, data: { complianceFacts: { "operation.interstate": true } } });
    await db.organization.update({ where: { id: no.org.id }, data: { complianceFacts: { "operation.interstate": false } } });
    // Inactive (approved) rule: nothing generated.
    await syncOrganizationTasks(yes.org.id);
    expect(await db.complianceTask.count({ where: { organizationId: yes.org.id, ruleId: rule.id } })).toBe(0);
    expect((await previewVersion(admin, v.id, yes.org.id)).length).toBe(1);

    await setRuleActive(admin, rule.id, true, rule.key);
    for (const o of [unknown, yes, no]) await syncOrganizationTasks(o.org.id);
    const statusFor = async (orgId: string) => (await db.complianceTask.findMany({ where: { organizationId: orgId, ruleId: rule.id } })).map((x) => x.status);
    expect(await statusFor(yes.org.id)).toEqual(["NOT_STARTED"]);
    expect(await statusFor(unknown.org.id)).toEqual(["APPLICABILITY_UNKNOWN"]);
    expect(await statusFor(no.org.id)).toEqual([]);

    // Confirming the fact resolves the unknown task.
    await db.organization.update({ where: { id: unknown.org.id }, data: { complianceFacts: { "operation.interstate": false } } });
    await syncOrganizationTasks(unknown.org.id);
    expect(await statusFor(unknown.org.id)).toEqual(["NOT_APPLICABLE"]);
    expect(await db.auditLog.count({ where: { action: { in: ["admin.rule.approve", "admin.rule.activate"] }, targetId: { in: [v.id, rule.id] } } })).toBe(2);

    await setRuleActive(admin, rule.id, false);
  });

  it("seeded regulatory rules stay inactive and pending professional review", async () => {
    expect(await db.complianceRule.count({ where: { isActive: true, key: { not: { startsWith: "TEST-" } } } })).toBe(0);
    const seeded = await db.complianceRuleVersion.findMany({ where: { rule: { key: { not: { startsWith: "TEST-" } } } }, select: { reviewStatus: true } });
    expect(seeded.length).toBeGreaterThan(0);
    expect(seeded.every((s) => s.reviewStatus === "PENDING_PROFESSIONAL_REVIEW")).toBe(true);
  });
});

describe("tenant isolation for fleet records and tasks", () => {
  it("other organizations can't read or change drivers, vehicles or tasks; scoped managers see only their units", async () => {
    const { getDriver, getVehicle, updateVehicle, listDrivers, assignDriver } = await import("@/server/modules/fleet");
    const { getTask } = await import("@/server/modules/tasks");
    const { NotFoundError } = await import("@/server/modules/scope");
    const { loadTenantContext } = await import("@/server/auth/session");
    const a = await makeOrgWithOwner(`IsoA ${uid()}`);
    const b = await makeOrgWithOwner(`IsoB ${uid()}`);
    await subscribe(a.org.id);
    await subscribe(b.org.id);
    const d1 = await createDriver(a.ctx, { firstName: "One", lastName: "A", licenseExpiresOn: isoIn(50) });
    const d2 = await createDriver(a.ctx, { firstName: "Two", lastName: "A", licenseExpiresOn: isoIn(60) });
    const v = await createVehicle(a.ctx, { type: "TRACTOR", unitNumber: "A1" });
    const task = await createCustomTask(a.ctx, { title: "A's task", dueOn: isoIn(5) });

    await expect(getDriver(b.ctx, d1.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getVehicle(b.ctx, v.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateVehicle(b.ctx, v.id, { type: "TRACTOR", unitNumber: "pwned" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getTask(b.ctx, task.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(completeTask(b.ctx, task.id, {})).rejects.toBeInstanceOf(NotFoundError);
    const bv = await createVehicle(b.ctx, { type: "TRACTOR", unitNumber: "B1" });
    await expect(assignDriver(b.ctx, bv.id, d1.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listTasks(b.ctx, { view: "all" })).some((x) => x.id === task.id)).toBe(false);

    const fm = await addMember(a.org.id, "org.fleet_manager");
    await db.organizationMember.update({ where: { organizationId_userId: { organizationId: a.org.id, userId: fm.user.id } }, data: { scopedDriverIds: [d1.id] } });
    const scoped = (await loadTenantContext(fm.user.id, a.org.id))!;
    expect((await listDrivers(scoped)).map((d) => d.id)).toEqual([d1.id]);
    await expect(getDriver(scoped, d2.id)).rejects.toBeInstanceOf(NotFoundError);
    const visible = (await listTasks(scoped, { view: "all", source: "record" })).map((x) => x.driverId);
    expect(visible).toEqual([d1.id]);
  });
});
