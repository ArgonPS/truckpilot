import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { loadTenantContext, type TenantContext } from "@/server/auth/session";
import { getEntitlements } from "@/server/modules/billing";
import { OPEN_STATUSES } from "@/server/compliance/engine";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { getSetting } from "@/server/settings";
import { daysBetween, isoDate, todayIn } from "@/lib/compliance/dates";
import { formatDate } from "@/lib/format";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";

/**
 * Reminder scheduler (daily). For each organization whose plan includes reminders:
 *  1. finds open tasks whose due date is on a reminder offset today (rule tasks use the rule's
 *     schedule; dates customers track use the admin "reminders.schedule" setting),
 *  2. creates one in-app notification per item and recipient (deduplicated),
 *  3. emails each recipient one digest per day (deduplicated, retried on failure, max 3 attempts).
 * Recipients: active members who can see the task (drivers only their own; scoped fleet managers
 * only their drivers/vehicles), unless they turned reminder emails off.
 */
export interface ReminderRun { organizations: number; notifications: number; emailsSent: number; emailsFailed: number }

type TaskRow = Prisma.ComplianceTaskGetPayload<{ include: { ruleVersion: { select: { reminderScheduleDays: true } } } }>;

function visibleTo(ctx: TenantContext, t: { driverId: string | null; vehicleId: string | null }) {
  if (!ctx.permissions.has("tasks:read")) return false;
  if (ctx.roleKey === "org.driver") return Boolean(ctx.driverId && t.driverId === ctx.driverId);
  const d = ctx.scopedDriverIds;
  const v = ctx.scopedVehicleIds;
  if (!d.length && !v.length) return true;
  if (!t.driverId && !t.vehicleId) return true;
  if (t.driverId) return d.length ? d.includes(t.driverId) : true;
  return v.length ? v.includes(t.vehicleId!) : true;
}

export function dueOffsetsMatch(daysUntilDue: number, ruleSchedule: number[] | null, record: { daysBefore: number[]; daysAfter: number[] }) {
  if (ruleSchedule && ruleSchedule.length) return ruleSchedule.includes(daysUntilDue);
  return daysUntilDue >= 0 ? record.daysBefore.includes(daysUntilDue) : record.daysAfter.includes(-daysUntilDue);
}

export async function runReminders(now = new Date(), opts: { organizationId?: string } = {}): Promise<ReminderRun> {
  const schedule = await getSetting("reminders.schedule");
  const orgs = await db.organization.findMany({ where: { deletedAt: null, status: { not: "SUSPENDED" }, ...(opts.organizationId ? { id: opts.organizationId } : {}) }, select: { id: true, name: true, timezone: true } });
  const run: ReminderRun = { organizations: 0, notifications: 0, emailsSent: 0, emailsFailed: 0 };
  for (const org of orgs) {
    const ent = await getEntitlements(org.id, now);
    if (!ent.features.has("feature.reminders")) continue;
    run.organizations++;
    const today = todayIn(org.timezone, now);
    const tasks: TaskRow[] = await db.complianceTask.findMany({
      where: { organizationId: org.id, status: { in: OPEN_STATUSES }, dueOn: { not: null, lte: new Date(today.getTime() + 400 * 86_400_000) } },
      include: { ruleVersion: { select: { reminderScheduleDays: true } } },
    });
    const due = tasks.filter((t) => dueOffsetsMatch(daysBetween(today, t.dueOn!), t.ruleVersion?.reminderScheduleDays ?? null, schedule));
    if (!due.length) continue;
    const members = await db.organizationMember.findMany({ where: { organizationId: org.id, status: "ACTIVE", userId: { not: null } }, include: { user: { select: { id: true, name: true, email: true, status: true, notificationPrefs: { where: { type: { in: ["reminders", "*"] }, channel: "EMAIL" } } } } } });
    for (const m of members) {
      if (!m.user || m.user.status !== "ACTIVE") continue;
      const ctx = await loadTenantContext(m.user.id, org.id);
      if (!ctx || ctx.organizationId !== org.id) continue;
      const mine = due.filter((t) => visibleTo(ctx, t));
      if (!mine.length) continue;
      const dateKey = isoDate(today);
      const items = mine.map((t) => {
        const d = daysBetween(today, t.dueOn!);
        const when = d === 0 ? "due today" : d > 0 ? `due in ${d} day${d === 1 ? "" : "s"}` : `${-d} day${d === -1 ? "" : "s"} overdue`;
        return { t, d, line: `• ${t.title} – ${when} (${formatDate(t.dueOn)})` };
      }).sort((a, b) => a.d - b.d);
      const created = await db.notification.createMany({
        data: items.map(({ t, d, line }) => ({
          organizationId: org.id, userId: m.user!.id, type: d < 0 ? "task_overdue" : "task_due", title: t.title, body: line.slice(2), linkPath: `/app/compliance/${t.id}`,
          dedupeKey: `reminder:${t.id}:${isoDate(t.dueOn!)}:${d}:${m.user!.id}`,
        })),
        skipDuplicates: true,
      });
      run.notifications += created.count;
      const pref = m.user.notificationPrefs.find((p) => p.type === "reminders") ?? m.user.notificationPrefs.find((p) => p.type === "*");
      if (!schedule.emailEnabled || pref?.enabled === false) continue;
      // One digest per recipient per day.
      const digest = await db.notification.upsert({
        where: { dedupeKey: `reminder_digest:${org.id}:${m.user.id}:${dateKey}` },
        update: {},
        create: { organizationId: org.id, userId: m.user.id, type: "reminder_digest", title: `${items.length} reminders`, body: items.map((i) => i.line).join("\n").slice(0, 4000), dedupeKey: `reminder_digest:${org.id}:${m.user.id}:${dateKey}`, linkPath: "/app/compliance" },
      });
      const log = await db.notificationLog.upsert({ where: { notificationId_channel: { notificationId: digest.id, channel: "EMAIL" } }, update: {}, create: { notificationId: digest.id, channel: "EMAIL" } });
      if (log.status === "SENT" || log.attempts >= 3) continue;
      try {
        const res = await sendTemplatedEmail("reminder_digest", m.user.email, {
          name: m.user.name, companyName: org.name, count: items.length, items: items.map((i) => i.line).join("\n"),
          appUrl: `${brand.url}/app/compliance`, preferencesUrl: `${brand.url}/app/settings/notifications`,
        }, { idempotencyKey: `reminder_digest:${org.id}:${m.user.id}:${dateKey}` });
        await db.notificationLog.update({ where: { id: log.id }, data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, providerMessageId: res.id, lastError: null } });
        run.emailsSent++;
      } catch (err) {
        await db.notificationLog.update({ where: { id: log.id }, data: { status: "FAILED", attempts: { increment: 1 }, lastError: String(err).slice(0, 500) } });
        run.emailsFailed++;
        logger.warn("reminders.email_failed", { organizationId: org.id, err: String(err) });
      }
    }
  }
  return run;
}

export async function listNotifications(ctx: TenantContext, limit = 30) {
  return db.notification.findMany({ where: { userId: ctx.userId, organizationId: ctx.organizationId, type: { not: "reminder_digest" } }, orderBy: { createdAt: "desc" }, take: limit });
}
export async function markNotificationsRead(ctx: TenantContext) {
  await db.notification.updateMany({ where: { userId: ctx.userId, organizationId: ctx.organizationId, readAt: null }, data: { readAt: new Date() } });
}
export async function setReminderEmailPreference(ctx: TenantContext, enabled: boolean) {
  await db.notificationPreference.upsert({ where: { userId_type_channel: { userId: ctx.userId, type: "reminders", channel: "EMAIL" } }, update: { enabled }, create: { userId: ctx.userId, type: "reminders", channel: "EMAIL", enabled } });
}
export async function getReminderEmailPreference(ctx: TenantContext) {
  const p = await db.notificationPreference.findUnique({ where: { userId_type_channel: { userId: ctx.userId, type: "reminders", channel: "EMAIL" } } });
  return p?.enabled ?? true;
}
