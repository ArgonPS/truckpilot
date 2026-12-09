import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCapIcon, UsersIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listCourses } from "@/server/modules/academy";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Training Academy" };

const AUDIENCE: Record<string, string> = { all: "Everyone", owners: "Owners and managers", drivers: "Drivers" };

export default async function AcademyPage() {
  const ctx = await requireOrgContext("training:access");
  const ent = await getEntitlements(ctx.organizationId);
  const canTeam = ctx.permissions.has("training:assign");
  if (!ent.features.has("feature.academy")) {
    return (<><PageHeader title="Training Academy" /><UpgradeNotice feature="feature.academy" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const courses = await listCourses(ctx);
  return (
    <>
      <PageHeader title="Training Academy" description="Self-paced courses with short quizzes. Completion records are issued by TruckPilot Pro and are not a government certification."
        actions={canTeam && <Button variant="outline" asChild><Link href="/app/academy/team"><UsersIcon /> Team progress</Link></Button>} />
      <p className="mb-4 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Reasonable-suspicion supervisor training is drafted for reviewers. It is not published here, and it is not mandatory training, until a qualified reviewer approves the content, the duration and the completion rule.</p>
      {courses.length === 0 ? (
        <EmptyState icon={GraduationCapIcon} title="No courses published yet" description="Courses appear here as they are published." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2" data-testid="course-list">
          {courses.map((c) => {
            const pct = c.progress?.percentComplete ?? 0;
            return (
              <Card key={c.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex flex-wrap gap-1.5">
                    {c.progress?.completedAt ? <Badge variant="success">Completed</Badge> : pct > 0 ? <Badge variant="accent">In progress</Badge> : null}
                    {c.assignment && <Badge variant="warning">Assigned{c.assignment.dueOn ? ` · due ${formatDate(c.assignment.dueOn)}` : ""}</Badge>}
                    {(c.sources as unknown[]).length > 0 && !c.reviewedByName && <Badge variant="outline">Not yet professionally reviewed</Badge>}
                  </div>
                  <CardTitle className="mt-2"><Link href={`/app/academy/${c.slug}`} className="hover:underline">{c.title}</Link></CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3 text-sm">
                  <p className="text-muted-foreground">{c.summary}</p>
                  <p className="text-xs text-muted-foreground">{c.estimatedMinutes} min · {c.level} · {AUDIENCE[c.audience] ?? c.audience}</p>
                  <div className="mt-auto h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title} progress`}>
                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <Button size="sm" variant={pct > 0 ? "outline" : "default"} className="w-fit" asChild><Link href={`/app/academy/${c.slug}`}>{c.progress?.completedAt ? "Review" : pct > 0 ? "Continue" : "Start course"}</Link></Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
