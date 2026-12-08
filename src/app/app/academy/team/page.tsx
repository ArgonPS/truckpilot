import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { teamProgress } from "@/server/modules/academy";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { AssignCourseForm } from "@/components/academy/academy-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Team training" };

export default async function TeamTrainingPage() {
  const ctx = await requireOrgContext("training:assign");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.academy")) return <UpgradeNotice feature="feature.academy" canManageBilling={ctx.permissions.has("billing:manage")} />;
  const { courses, rows } = await teamProgress(ctx);
  return (
    <>
      <PageHeader title="Team training" description="Assign courses and see who has finished them." />
      {ent.access.canWrite && courses.length > 0 && (
        <Card className="mb-6">
          <CardHeader><CardTitle className="text-base">Assign a course</CardTitle></CardHeader>
          <CardContent><AssignCourseForm courses={courses} members={rows.map((r) => ({ userId: r.userId, name: r.name, role: r.role }))} /></CardContent>
        </Card>
      )}
      <Card className="overflow-x-auto">
        <Table data-testid="team-progress">
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              {courses.map((c) => <TableHead key={c.id} className="min-w-36">{c.title}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.userId}>
                <TableCell><span className="font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{r.role}</span></TableCell>
                {r.courses.map((c) => (
                  <TableCell key={c.courseId} className="text-sm">
                    {c.completedAt ? <span className="text-success">Done {formatDate(c.completedAt)}</span> : c.percent > 0 ? `${c.percent}%` : c.assigned ? "Not started" : <span className="text-muted-foreground">–</span>}
                    {c.assigned && !c.completedAt && <span className="block text-xs text-warning">Assigned{c.dueOn ? `, due ${formatDate(c.dueOn)}` : ""}</span>}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
