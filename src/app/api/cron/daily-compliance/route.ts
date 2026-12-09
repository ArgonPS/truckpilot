import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { db } from "@/server/db/client";
import { syncOrganizationTasks } from "@/server/compliance/engine";
import { runReminders } from "@/server/modules/reminders";
import { buildMonthlyReport, importPublicSafety, monitorOrganization, recordJob, remindUnfiled, runWeeklyDigest } from "@/server/modules/operations";
import { logger } from "@/lib/logger";

/** Daily: regenerate tasks (new occurrences, overdue status) for every organization, then send reminders. */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const orgs = await db.organization.findMany({ where: { deletedAt: null }, select: { id: true } });
  let synced = 0;
  const errors: string[] = [];
  for (const o of orgs) {
    try {
      await syncOrganizationTasks(o.id);
      synced++;
    } catch (err) {
      errors.push(o.id);
      logger.error("cron.task_sync_failed", { organizationId: o.id, err: String(err) });
    }
  }
  const reminders = await runReminders();
  const ops = { monitored: 0, safety: 0, reports: 0, monitorErrors: 0 };
  const day = new Date().getUTCDate();
  for (const o of orgs) {
    try {
      await monitorOrganization(o.id);
      ops.monitored++;
    } catch (err) {
      ops.monitorErrors++;
      logger.error("cron.monitor_failed", { organizationId: o.id, err: String(err) });
    }
    try {
      const safety = await importPublicSafety(o.id);
      if (safety.status === "ok") ops.safety++;
    } catch (err) {
      logger.error("cron.safety_import_failed", { organizationId: o.id, err: String(err) });
    }
    if (day === 1) {
      try {
        const report = await buildMonthlyReport(o.id);
        if (report.status === "sent") ops.reports++;
      } catch (err) {
        logger.error("cron.monthly_report_failed", { organizationId: o.id, err: String(err) });
      }
    }
  }
  const unfiled = await remindUnfiled().catch((err) => {
    logger.error("cron.unfiled_failed", { err: String(err) });
    return 0;
  });
  const weekly = await runWeeklyDigest().catch((err) => {
    logger.error("cron.weekly_failed", { err: String(err) });
    return { skipped: true as const };
  });
  await recordJob("daily-compliance", "ok", undefined, { ...ops, unfiled, weekly }).catch(() => undefined);
  return NextResponse.json({ organizations: orgs.length, synced, syncErrors: errors.length, reminders, ops, unfiled, weekly });
}
