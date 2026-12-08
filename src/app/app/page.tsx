import type { Metadata } from "next";
import { CheckCircle2Icon, CircleIcon, AlertTriangleIcon, CalendarClockIcon, FileWarningIcon, MegaphoneIcon, TruckIcon, UserCheckIcon, UsersIcon, ActivityIcon, InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getOrganizationOverview } from "@/server/modules/organizations";
import { getSetupChecklist } from "@/server/modules/setup";
import { SetupDismissButton } from "@/components/app/setup-dismiss";
import { listActiveAnnouncements } from "@/server/modules/catalog";
import { computeReadiness } from "@/lib/readiness";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import Link from "next/link";
import { db } from "@/server/db/client";

export const metadata: Metadata = { title: "Overview" };

const ACTION_LABELS: Record<string, string> = {
  "org.create": "Organization created", "org.update": "Company profile updated", "member.invite": "Team member invited",
  "member.accept_invite": "Team member joined", "member.revoke": "Team member removed",
  "driver.create": "Driver added", "driver.update": "Driver updated", "vehicle.create": "Vehicle added", "vehicle.update": "Vehicle updated",
  "vehicle.assign_driver": "Driver assigned to vehicle", "vehicle.maintenance.add": "Maintenance logged", "vehicle.inspection.add": "Inspection logged",
  "document.upload": "Document uploaded", "document.version_upload": "New document version uploaded", "document.preview": "Document previewed", "document.update": "Document details updated",
  "document.delete": "Document deleted", "document.download": "Document downloaded", "document.quarantined": "Upload blocked by security scan",
  "task.complete": "Task completed", "task.create": "Task added", "task.status": "Task status changed", "support.ticket.create": "Support request opened",
  "subscription.activated": "Subscription activated", "report.export": "Report exported",
};

export default async function OverviewPage() {
  const ctx = await requireOrgContext();
  const [o, announcements, latestAssessment, usdotConflict] = await Promise.all([
    getOrganizationOverview(ctx),
    listActiveAnnouncements(),
    db.complianceAssessment.findFirst({ where: { organizationId: ctx.organizationId }, orderBy: { createdAt: "desc" }, select: { id: true, suggestedPlanKey: true, createdAt: true } }),
    db.auditLog.findFirst({ where: { organizationId: ctx.organizationId, action: "org.usdot_already_claimed" }, select: { id: true } }),
  ]);
  const readiness = computeReadiness(o.taskStatuses);
  const setup = await getSetupChecklist(ctx);
  const showQuickStart = !setup.dismissed && !(setup.complete && setup.percent === 100);
  const authority = o.org.carrierProfile?.operatingAuthorityStatus;

  return (
    <>
      <PageHeader
        title={o.org.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>USDOT {o.org.usdotNumber ?? <em>not provided</em>}</span>
            <span aria-hidden>·</span>
            <span>Operating authority: {authority ?? <em>not available</em>}</span>
            {o.subscription && <Badge variant="accent">{o.subscription.plan.name} plan</Badge>}
          </span>
        }
      />

      {usdotConflict && !o.org.usdotNumber && (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm" role="status">
          The USDOT number you entered is already linked to another TruckPilot Pro account, so we didn&apos;t add it to yours. <Link href="/contact?topic=usdot-ownership" className="underline">Contact support</Link> to verify ownership.
        </div>
      )}
      {showQuickStart && setup.steps.length > 0 && (
        <Card className="mb-4" data-testid="quick-start">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Get set up</CardTitle>
              {setup.canDismiss && <SetupDismissButton dismissed={false} />}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={setup.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
              <div className="h-full bg-accent" style={{ width: `${setup.percent}%` }} />
            </div>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3 text-sm sm:grid-cols-2">
              {setup.steps.map((step) => (
                <li key={step.key} className="flex items-start gap-2" data-testid={`setup-${step.key}`}>
                  {step.done ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" /> : <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="To do" />}
                  <span>
                    {step.done ? <span className="text-muted-foreground line-through">{step.label}</span> : <Link href={step.href} className="font-medium text-accent underline-offset-2 hover:underline">{step.label}</Link>}
                    {step.optional && !step.done && <span className="text-xs text-muted-foreground"> (optional)</span>}
                    {!step.done && <span className="block text-xs text-muted-foreground">{step.help}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
      {setup.dismissed && !setup.complete && setup.canDismiss && <div className="mb-2 flex justify-end"><SetupDismissButton dismissed /></div>}
      {latestAssessment && (
        <p className="mb-4 text-sm"><Link href={`/assessment/results/${latestAssessment.id}`} className="text-accent underline">View your preliminary assessment</Link> from {formatDate(latestAssessment.createdAt, { dateStyle: "medium" })}.</p>
      )}
      {announcements.map((a) => (
        <div key={a.id} className="mb-4 flex gap-3 rounded-xl border border-accent/30 bg-accent-soft p-4 text-sm">
          <MegaphoneIcon className="size-5 shrink-0 text-accent" aria-hidden />
          <div><p className="font-semibold">{a.title}</p><p className="text-muted-foreground">{a.body}</p></div>
        </div>
      ))}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="sm:col-span-2 xl:col-span-1" data-testid="readiness-card">
          <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Checklist completion</CardTitle></CardHeader>
          <CardContent>
            {readiness.percent === null ? (
              <p className="text-sm text-muted-foreground">No applicable tasks yet.</p>
            ) : (
              <>
                <p className="text-3xl font-bold text-primary">{readiness.percent}%</p>
                <div className="mt-2 h-2 rounded-full bg-muted" role="progressbar" aria-valuenow={readiness.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist completion">
                  <div className="h-2 rounded-full bg-accent" style={{ width: `${readiness.percent}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{readiness.completed} of {readiness.applicable} applicable tasks complete{readiness.unknown > 0 && ` · ${readiness.unknown} need your confirmation`}</p>
              </>
            )}
            <p className="mt-3 flex gap-1.5 text-[11px] leading-snug text-muted-foreground"><InfoIcon className="size-3.5 shrink-0" />Reflects checklist completion only. Not a government safety rating or certification of compliance.</p>
          </CardContent>
        </Card>
        {[
          { label: "Active drivers", value: o.activeDrivers, icon: UsersIcon },
          { label: "Active vehicles", value: o.activeVehicles, icon: TruckIcon },
          { label: "Overdue tasks", value: o.overdue, icon: AlertTriangleIcon, tone: o.overdue > 0 ? "text-destructive" : undefined },
        ].map(({ label, value, icon: Icon, tone }) => (
          <Card key={label}>
            <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle><Icon className="size-4 text-accent" aria-hidden /></CardHeader>
            <CardContent><p className={`text-3xl font-bold text-primary ${tone ?? ""}`}>{value}</p></CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2"><CalendarClockIcon className="size-4 text-accent" /> Upcoming deadlines (30 days)</CardTitle></CardHeader>
          <CardContent>
            {o.upcoming.length === 0 ? (
              <EmptyState className="py-8" title="Nothing due in the next 30 days" description="Deadlines from your compliance tasks will appear here." />
            ) : (
              <ul className="divide-y">
                {o.upcoming.map((t) => (
                  <li key={t.id} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <Link href={`/app/compliance/${t.id}`} className="min-w-0 hover:underline sm:truncate">{t.title}</Link>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge variant={TASK_STATUS_VARIANT[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
                      <span className="text-muted-foreground sm:w-24 sm:text-right">{formatDate(t.dueOn)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <div className="grid gap-4">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><FileWarningIcon className="size-4 text-accent" /> Documents needing attention</CardTitle></CardHeader>
            <CardContent><Link href="/app/documents?expiring=30" className="text-3xl font-bold text-primary hover:underline">{o.docsAttention}</Link><p className="text-xs text-muted-foreground">Expiring within 30 days or awaiting a security scan</p></CardContent>
          </Card>
          <Card data-testid="learning-card">
            <CardHeader><CardTitle className="flex items-center gap-2"><UserCheckIcon className="size-4 text-accent" /> Training and help</CardTitle></CardHeader>
            <CardContent className="grid gap-1 text-sm">
              {o.trainingDue > 0 && <Link href="/app/academy" className="font-medium text-primary hover:underline">{o.trainingDue} assigned course{o.trainingDue === 1 ? "" : "s"} to finish</Link>}
              <Link href="/app/academy" className="hover:underline">Training academy</Link>
              <Link href="/app/help" className="hover:underline">Help center and assistant</Link>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle className="flex items-center gap-2"><ActivityIcon className="size-4 text-accent" /> Recent activity</CardTitle></CardHeader>
        <CardContent>
          {o.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {o.activity.map((a) => (
                <li key={a.id} className="flex justify-between gap-3">
                  <span>{ACTION_LABELS[a.action] ?? a.action}{a.actor && <span className="text-muted-foreground"> · {a.actor.name}</span>}</span>
                  <span className="shrink-0 text-muted-foreground">{formatDate(a.createdAt, { dateStyle: "medium", timeStyle: "short" })}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
