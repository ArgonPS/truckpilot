import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { runReminders, setReminderEmailPreference } from "@/server/modules/reminders";
import { createDriver, createVehicle } from "@/server/modules/fleet";
import { createCustomTask } from "@/server/modules/tasks";
import { createTicket, getTicket, getTicketForStaff, listTickets, replyAsCustomer, staffReply, SupportError } from "@/server/modules/support";
import { exportCsv, getComplianceReport } from "@/server/modules/reports";
import { getDevOutbox } from "@/server/providers/email";
import { NotFoundError } from "@/server/modules/scope";
import { addMember, isoIn, makeOrgWithOwner, makeStaff, subscribe } from "./helpers";

const uid = () => Math.random().toString(36).slice(2, 8);
// Noon-ish UTC so "today" is the same calendar date in the organization's US time zone.
const NOW = new Date(`${isoIn(0)}T18:00:00Z`);
const outboxFor = (email: string) => getDevOutbox().filter((m) => m.to === email);

describe("expiration reminders", () => {
  it("sends one daily digest per person for items on the schedule, and never twice", async () => {
    const t = await makeOrgWithOwner(`Remind ${uid()}`);
    await subscribe(t.org.id);
    await createDriver(t.ctx, { firstName: "Thirty", lastName: "Days", medicalCertExpiresOn: isoIn(30) });
    await createVehicle(t.ctx, { type: "TRACTOR", unitNumber: "R1", registrationExpiresOn: isoIn(29) }); // not a reminder day
    await createCustomTask(t.ctx, { title: "Overdue paperwork", dueOn: isoIn(-7) });

    const r1 = await runReminders(NOW, { organizationId: t.org.id });
    expect(r1).toMatchObject({ organizations: 1, notifications: 2, emailsSent: 1 });
    const mail = outboxFor(t.owner.email).at(-1)!;
    expect(mail.text).toContain("Medical certificate expires – Thirty Days");
    expect(mail.text).toContain("due in 30 days");
    expect(mail.text).toContain("7 days overdue");
    expect(mail.text).not.toContain("Registration expires");

    const r2 = await runReminders(NOW, { organizationId: t.org.id });
    expect(r2).toMatchObject({ notifications: 0, emailsSent: 0 });
    expect(outboxFor(t.owner.email).filter((m) => m.subject === mail.subject).length).toBe(1);
  });

  it("respects the email preference and only reminds people about records they can see", async () => {
    const t = await makeOrgWithOwner(`Prefs ${uid()}`);
    await subscribe(t.org.id);
    const d = await createDriver(t.ctx, { firstName: "Scoped", lastName: "Driver", licenseExpiresOn: isoIn(14) });
    await createCustomTask(t.ctx, { title: "Company-level task", dueOn: isoIn(7) });
    const driverUser = await addMember(t.org.id, "org.driver");
    await db.organizationMember.update({ where: { organizationId_userId: { organizationId: t.org.id, userId: driverUser.user.id } }, data: { driverId: d.id } });
    await setReminderEmailPreference(t.ctx, false);

    const r = await runReminders(NOW, { organizationId: t.org.id });
    expect(r.emailsSent).toBe(1); // only the driver; the owner opted out of email
    expect(outboxFor(t.owner.email).length).toBe(0);
    const driverMail = outboxFor(driverUser.user.email).at(-1)!;
    expect(driverMail.text).toContain("Driver's license expires – Scoped Driver");
    expect(driverMail.text).not.toContain("Company-level task");
    // The owner still gets in-app notifications.
    expect(await db.notification.count({ where: { userId: t.owner.id, type: "task_due" } })).toBe(2);
  });

  it("doesn't remind accounts without an active plan", async () => {
    const t = await makeOrgWithOwner(`Unpaid ${uid()}`);
    await db.complianceTask.create({ data: { organizationId: t.org.id, source: "custom", title: "x", dueOn: new Date(`${isoIn(7)}T00:00:00Z`), occurrenceKey: `custom:${uid()}:x` } });
    expect((await runReminders(NOW, { organizationId: t.org.id })).organizations).toBe(0);
  });
});

describe("support tickets", () => {
  it("customers see their own tickets; staff internal notes stay internal; replies email the customer", async () => {
    const t = await makeOrgWithOwner(`Support ${uid()}`);
    const fm = await addMember(t.org.id, "org.fleet_manager");
    const ticket = await createTicket(fm.ctx, { subject: "Upload question", category: "documents", body: "How do I upload a new version?" });
    expect(outboxFor(fm.user.email).at(-1)!.text).toContain(`TP-${String(ticket.number).padStart(5, "0")}`);
    expect((await listTickets(t.ctx)).map((x) => x.id)).toContain(ticket.id); // owner sees company tickets
    const other = await addMember(t.org.id, "org.fleet_manager");
    expect((await listTickets(other.ctx)).length).toBe(0);
    await expect(getTicket(other.ctx, ticket.id)).rejects.toBeInstanceOf(NotFoundError);
    const stranger = await makeOrgWithOwner(`Stranger ${uid()}`);
    await expect(getTicket(stranger.ctx, ticket.id)).rejects.toBeInstanceOf(NotFoundError);

    const agent = await makeStaff("SUPPORT_AGENT");
    await staffReply(agent, ticket.id, { body: "Customer seems confused about versions", internal: true });
    await staffReply(agent, ticket.id, { body: "Open the document and drop the file on 'Upload a new version'.", internal: false });
    const seen = await getTicket(fm.ctx, ticket.id);
    expect(seen.messages.map((m) => m.body)).not.toContain("Customer seems confused about versions");
    expect(seen.status).toBe("PENDING_CUSTOMER");
    expect((await getTicketForStaff(agent, ticket.id)).messages).toHaveLength(3);
    expect(outboxFor(fm.user.email).some((m) => m.text.includes("/app/help/"))).toBe(true);

    await replyAsCustomer(fm.ctx, ticket.id, "Thanks, that worked");
    expect((await getTicket(fm.ctx, ticket.id)).status).toBe("PENDING_STAFF");
    await expect(replyAsCustomer(fm.ctx, ticket.id, " ")).rejects.toBeInstanceOf(SupportError);
    const noSupport = { ...(await makeStaff("SUPPORT_AGENT")), permissions: new Set(["admin:access" as const]) };
    await expect(getTicketForStaff(noSupport, ticket.id)).rejects.toThrow();
  });

  it("marks Professional tickets high so staff answer them first", async () => {
    const pro = await makeOrgWithOwner(`Pro support ${uid()}`);
    await subscribe(pro.org.id, "professional");
    const high = await createTicket(pro.ctx, { subject: "Need a hand", category: "other", body: "The checklist will not save." });
    expect(high.priority).toBe("HIGH");

    const starter = await makeOrgWithOwner(`Starter support ${uid()}`);
    await subscribe(starter.org.id, "starter");
    const normal = await createTicket(starter.ctx, { subject: "Small question", category: "other", body: "Where do I find the calendar?" });
    expect(normal.priority).toBe("NORMAL");
  });
});

describe("reports and exports", () => {
  it("summarizes checklist completion and exports scoped CSVs", async () => {
    const t = await makeOrgWithOwner(`Report ${uid()}`);
    await subscribe(t.org.id);
    await createDriver(t.ctx, { firstName: "=cmd", lastName: "Injection", licenseExpiresOn: isoIn(20) });
    await createVehicle(t.ctx, { type: "TRAILER", unitNumber: "TR-9", insuranceExpiresOn: isoIn(45) });
    const r = await getComplianceReport(t.ctx);
    expect(r.readiness.applicable).toBe(2);
    expect(r.upcoming.length).toBe(2);
    expect(r.drivers[0].dqTotal).toBeGreaterThan(0);
    const csv = await exportCsv(t.ctx, "drivers");
    expect(csv.split("\r\n")[0]).toMatch(/first name/i);
    expect(csv).toContain("'=cmd");
    expect(await exportCsv(t.ctx, "vehicles")).toContain("TR-9");
    expect(await exportCsv(t.ctx, "tasks")).toContain("Insurance expires");

    const other = await makeOrgWithOwner(`Other ${uid()}`);
    expect(await exportCsv(other.ctx, "drivers")).not.toContain("Injection");
    const driverUser = await addMember(t.org.id, "org.driver");
    await expect(getComplianceReport(driverUser.ctx)).rejects.toThrow();
  });
});
