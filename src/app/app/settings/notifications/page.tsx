import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgContext } from "@/server/auth/session";
import { getReminderEmailPreference, listNotifications } from "@/server/modules/reminders";
import { getSetting } from "@/server/settings";
import { formatDate } from "@/lib/format";
import { ReminderEmailForm } from "@/components/app/notification-settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationSettingsPage() {
  const ctx = await requireOrgContext();
  const [enabled, schedule, notifications] = await Promise.all([getReminderEmailPreference(ctx), getSetting("reminders.schedule"), listNotifications(ctx, 30)]);
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Expiration and deadline reminders</CardTitle>
          <CardDescription>
            Reminders go out {schedule.daysBefore.filter((d) => d > 0).join(", ")} days before a due date, on the day, and {schedule.daysAfter.join(", ")} days after if it&apos;s still open. One summary email per day at most. Account, security and billing emails are always sent.
          </CardDescription>
        </CardHeader>
        <CardContent><ReminderEmailForm enabled={enabled} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Recent notifications</CardTitle></CardHeader>
        <CardContent>
          {notifications.length === 0 ? <p className="text-sm text-muted-foreground">No notifications yet.</p> : (
            <ul className="divide-y text-sm" data-testid="notifications-list">
              {notifications.map((n) => (
                <li key={n.id} className="flex justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    {n.linkPath ? <Link href={n.linkPath} className="font-medium hover:underline">{n.title}</Link> : <span className="font-medium">{n.title}</span>}
                    {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDate(n.createdAt, { dateStyle: "medium" })}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
