import type { Metadata } from "next";
import { AlertTriangleIcon, CalendarClockIcon, FileWarningIcon, MegaphoneIcon, TruckIcon, UserCheckIcon, UsersIcon, ActivityIcon, InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getOrganizationOverview } from "@/server/modules/organizations";
import { listActiveAnnouncements } from "@/server/modules/catalog";
import { computeReadiness } from "@/lib/readiness";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { db } from "@/server/db/client";

export const metadata: Metadata = { title: "Overview" };

const ACTION_LABELS: Record<string, string> = {
  "org.create": "Organization created", "org.update": "Company profile updated", "member.invite": "Team member invited",
  "member.accept_invite": "Team member joined", "member.revoke": "Team member removed",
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

      {!o.subscription && ctx.permissions.has("billing:read") && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-accent bg-card p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="choose-plan-banner">
          <div>
            <p className="font-semibold text-primary">Finish setting up: choose your plan</p>
            <p className="text-sm text-muted-foreground">Your dashboard features turn on once your subscription payment is confirmed.</p>
          </div>
          <Button variant="accent" asChild><Link href={`/app/billing${latestAssessment?.suggestedPlanKey ? `?plan=${latestAssessment.suggestedPlanKey}` : ""}`}>View plans</Link></Button>
        </div>
      )}
      {usdotConflict && !o.org.usdotNumber && (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm" role="status">
          The USDOT number you entered is already linked to another TruckPilot account, so we didn&apos;t add it to yours. <Link href="/contact?topic=usdot-ownership" className="underline">Contact support</Link> to verify ownership.
        </div>
      )}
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
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2"><CalendarClockIcon className="size-4 text-accent" /> Upcoming deadlines (30 days)</CardTitle></CardHeader>
          <CardContent>
            {o.upcoming.length === 0 ? (
              <EmptyState className="py-8" title="Nothing due in the next 30 days" description="Deadlines from your compliance tasks will appear here." />
            ) : (
              <ul className="divide-y">
                {o.upcoming.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <span className="truncate">{t.title}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge variant={TASK_STATUS_VARIANT[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
                      <span className="w-24 text-right text-muted-foreground">{formatDate(t.dueOn)}</span>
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
            <CardContent><p className="text-3xl font-bold text-primary">{o.docsAttention}</p><p className="text-xs text-muted-foreground">Expiring within 30 days or awaiting a security scan</p></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><UserCheckIcon className="size-4 text-accent" /> Compliance specialist</CardTitle></CardHeader>
            <CardContent className="text-sm">
              {o.specialist ? <p className="font-medium">{o.specialist.specialist.user.name}</p> : <p className="text-muted-foreground">No specialist assigned. Specialists are part of the Managed plan when it becomes available.</p>}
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
