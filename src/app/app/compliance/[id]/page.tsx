import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { anchorFieldFor, getTask } from "@/server/modules/tasks";
import { listDocuments } from "@/server/modules/documents";
import { listMembers } from "@/server/modules/organizations";
import { getEntitlements } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { formatDate } from "@/lib/format";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import { PageHeader } from "@/components/app/page-header";
import { SOURCE_LABEL } from "@/components/tasks/task-list";
import { AssignTaskForm, CommentForm, CompleteTaskForm, DeleteTaskButton, LinkEvidenceForm, TaskStatusForm } from "@/components/tasks/task-forms";
import { DocList } from "@/components/documents/doc-list";
import { DocumentUploader } from "@/components/documents/uploader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Task" };

const FIELD_LABEL: Record<string, string> = {
  "driver.licenseExpiresOn": "license", "driver.medicalCertExpiresOn": "medical certificate", "driver.lastMvrReviewOn": "driving record review",
  "driver.lastClearinghouseQueryOn": "Clearinghouse query", "vehicle.registrationExpiresOn": "registration", "vehicle.inspectionExpiresOn": "periodic inspection",
  "vehicle.insuranceExpiresOn": "insurance", "org.insuranceExpiresOn": "insurance policy",
};
const ACTIVITY: Record<string, string> = { created: "Created", completed: "Completed", status_changed: "Status changed", assigned: "Assignment changed", evidence_added: "Document attached", reopened: "Reopened", superseded: "Replaced by a newer occurrence" };

export default async function TaskPage({ params }: PageProps<"/app/compliance/[id]">) {
  const ctx = await requireOrgContext("tasks:read");
  const { id } = await params;
  const task = await getTask(ctx, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!task) notFound();
  const [ent, docs, members] = await Promise.all([
    getEntitlements(ctx.organizationId),
    ctx.permissions.has("documents:read") ? listDocuments(ctx, task.driverId ? { driverId: task.driverId } : task.vehicleId ? { vehicleId: task.vehicleId } : {}) : Promise.resolve([]),
    ctx.permissions.has("members:read") ? listMembers(ctx) : Promise.resolve([]),
  ]);
  const canWrite = ctx.permissions.has("tasks:write") && ent.access.canWrite && ent.features.has("feature.checklist");
  const canUpload = ctx.permissions.has("documents:write") && ent.access.canWrite && ent.features.has("feature.documents");
  const anchor = anchorFieldFor(task);
  const what = anchor ? FIELD_LABEL[anchor.field] ?? "record" : null;
  const anchorUi = anchor ? (anchor.meaning === "new_expiration"
    ? { label: `New ${what} expiration date (optional)`, hint: "Saving it updates the record and schedules the next reminder." }
    : { label: `Date the ${what} was done (optional)`, hint: "Used to calculate when it's next due." }) : null;
  const required = Array.isArray(task.ruleVersion?.requiredEvidence) ? (task.ruleVersion!.requiredEvidence as string[]) : [];
  const linked = new Set(task.documents.map((d) => d.document.id));
  const open = !["COMPLETED", "NOT_APPLICABLE"].includes(task.status);

  return (
    <>
      <Link href="/app/compliance" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Compliance Center</Link>
      <PageHeader
        title={task.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={TASK_STATUS_VARIANT[task.status]}>{TASK_STATUS_LABEL[task.status]}</Badge>
            <span>{task.dueOn ? `Due ${formatDate(task.dueOn)}` : "No due date"}</span>
            <span aria-hidden>·</span>
            <span>{SOURCE_LABEL[task.source]}</span>
            {task.driver && <><span aria-hidden>·</span><Link className="underline" href={`/app/drivers/${task.driver.id}`}>{task.driver.firstName} {task.driver.lastName}</Link></>}
            {task.vehicle && <><span aria-hidden>·</span><Link className="underline" href={`/app/vehicles/${task.vehicle.id}`}>{task.vehicle.type === "TRAILER" ? "Trailer" : "Unit"} {task.vehicle.unitNumber}</Link></>}
          </span>
        }
        actions={canWrite && task.source === "custom" && <DeleteTaskButton taskId={task.id} />}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="grid content-start gap-4 lg:col-span-3">
          <Card>
            <CardHeader><CardTitle>About this task</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {task.instructions && <p className="whitespace-pre-line">{task.instructions}</p>}
              {task.source === "record" && <p className="text-muted-foreground">This reminder comes from a date in your own records. It tells you something is coming up; it isn&apos;t a determination about what the law requires of you.</p>}
              {task.ruleVersion && (
                <div className="rounded-lg border bg-muted/40 p-3 text-xs">
                  <p className="font-medium">{task.ruleVersion.title}</p>
                  {task.ruleVersion.description && <p className="mt-1 text-muted-foreground">{task.ruleVersion.description}</p>}
                  {task.ruleVersion.sourceCitation && (
                    <p className="mt-2">Source: {task.ruleVersion.sourceUrl ? <a href={task.ruleVersion.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">{task.ruleVersion.sourceCitation}<ExternalLinkIcon className="size-3" /></a> : task.ruleVersion.sourceCitation}</p>
                  )}
                  {task.ruleVersion.reviewedByName && <p className="mt-1 text-muted-foreground">Reviewed by {task.ruleVersion.reviewedByName}{task.ruleVersion.lastReviewedAt && ` on ${formatDate(task.ruleVersion.lastReviewedAt)}`}.</p>}
                </div>
              )}
              {task.status === "APPLICABILITY_UNKNOWN" && (
                <p className="flex gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3"><InfoIcon className="mt-0.5 size-4 shrink-0" />We don&apos;t have enough information to tell whether this applies to you, so it isn&apos;t counted as overdue or incomplete. Answer the questions in <Link href="/app/settings/compliance" className="underline">your operation details</Link>, or mark it as not applicable.</p>
              )}
              {task.completionNote && <p><span className="font-medium">{task.status === "NOT_APPLICABLE" ? "Reason:" : "Completion note:"}</span> {task.completionNote}</p>}
              {task.completedAt && <p className="text-muted-foreground">Completed {formatDate(task.completedAt, { dateStyle: "medium", timeStyle: "short" })}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Evidence</CardTitle>
              {required.length > 0 && <CardDescription>Suggested: {required.join(", ")}</CardDescription>}
            </CardHeader>
            <CardContent className="grid gap-4">
              <DocList docs={task.documents.map((d) => d.document)} empty="No documents attached." />
              {canWrite && canUpload && open && (
                <>
                  <DocumentUploader compact fixed={{ taskId: task.id, driverId: task.driverId ?? undefined, vehicleId: task.vehicleId ?? undefined }} label="Upload a supporting document" />
                  <LinkEvidenceForm taskId={task.id} documents={docs.filter((d) => !linked.has(d.id) && d.status === "ACTIVE").map((d) => ({ id: d.id, label: d.title }))} />
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Comments and history</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              {task.comments.length > 0 && (
                <ul className="grid gap-3">
                  {task.comments.map((c) => (
                    <li key={c.id} className="rounded-lg border p-3 text-sm">
                      <p className="mb-1 text-xs text-muted-foreground">{c.author?.name ?? "Team member"} · {formatDate(c.createdAt, { dateStyle: "medium", timeStyle: "short" })}</p>
                      <p className="whitespace-pre-line">{c.body}</p>
                    </li>
                  ))}
                </ul>
              )}
              {canWrite && <CommentForm taskId={task.id} />}
              <ul className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
                {task.activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3"><span>{ACTIVITY[a.action] ?? a.action}{a.toStatus && a.action === "status_changed" ? `: ${TASK_STATUS_LABEL[a.toStatus]}` : ""}</span><span>{formatDate(a.createdAt, { dateStyle: "medium", timeStyle: "short" })}</span></li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-4 lg:col-span-2">
          {canWrite && open && task.status !== "APPLICABILITY_UNKNOWN" && (
            <Card>
              <CardHeader><CardTitle>Complete</CardTitle></CardHeader>
              <CardContent><CompleteTaskForm taskId={task.id} anchor={anchorUi} evidenceRequired={required.length > 0} /></CardContent>
            </Card>
          )}
          {canWrite && (
            <Card>
              <CardHeader><CardTitle>{open ? "Status" : "Reopen"}</CardTitle></CardHeader>
              <CardContent className="grid gap-4">
                <TaskStatusForm taskId={task.id} current={task.status} />
                {members.length > 0 && <AssignTaskForm taskId={task.id} current={task.assignee?.id ?? ""} members={members.filter((m) => m.status === "ACTIVE" && m.userId).map((m) => ({ id: m.userId!, label: m.user?.name ?? m.user?.email ?? "Member" }))} />}
              </CardContent>
            </Card>
          )}
          {!canWrite && task.assignee && <Card><CardContent className="pt-5 text-sm">Assigned to {task.assignee.name}</CardContent></Card>}
        </div>
      </div>
    </>
  );
}
