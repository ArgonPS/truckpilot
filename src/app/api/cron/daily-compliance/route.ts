import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { db } from "@/server/db/client";
import { syncOrganizationTasks } from "@/server/compliance/engine";
import { runReminders } from "@/server/modules/reminders";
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
  return NextResponse.json({ organizations: orgs.length, synced, syncErrors: errors.length, reminders });
}
