import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react";
import { requireStaff } from "@/server/auth/session";
import { getRuleWithVersions, previewVersion } from "@/server/modules/rules-admin";
import { NotFoundError } from "@/server/modules/scope";
import { db } from "@/server/db/client";
import { formatDate } from "@/lib/format";
import { TASK_STATUS_LABEL } from "@/lib/task-status";
import { PageHeader } from "@/components/app/page-header";
import { ActivationForm, ApproveForm, NewVersionForm, SubmitForReviewButton } from "@/components/admin/rule-forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";

export const metadata: Metadata = { title: "Compliance rule" };

const REVIEW_VARIANT = { DRAFT: "secondary", PENDING_PROFESSIONAL_REVIEW: "warning", APPROVED: "success", RETIRED: "outline" } as const;
const json = (v: unknown) => (v == null ? "" : JSON.stringify(v, null, 2));

export default async function RulePage({ params, searchParams }: PageProps<"/admin/rules/[id]">) {
  const staff = await requireStaff("admin:rules:read");
  const { id } = await params;
  const sp = await searchParams;
  const rule = await getRuleWithVersions(staff, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!rule) notFound();
  const canManage = staff.permissions.has("admin:rules:manage");
  const superAdmin = staff.permissions.has("admin:rules:approve");
  const current = rule.versions.find((v) => v.id === rule.currentVersionId) ?? null;
  const latest = rule.versions[0];
  const canPreview = canManage && staff.permissions.has("admin:customers:read");
  const orgs = canPreview ? await db.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: 200 }) : [];
  const previewId = typeof sp.preview === "string" ? sp.preview : null;
  const previewOrg = typeof sp.org === "string" ? sp.org : null;
  const preview = canPreview && previewId && previewOrg ? await previewVersion(staff, previewId, previewOrg).catch(() => null) : null;

  return (
    <>
      <Link href="/admin/rules" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Compliance rules</Link>
      <PageHeader
        title={current?.title ?? latest?.title ?? rule.key}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{rule.key}</span> · {rule.category.name} · {rule._count.tasks} customer tasks {rule.isActive ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</span>}
      />
      {sp.saved && <p role="status" className="mb-4 rounded-lg border border-success/30 bg-success-soft p-3 text-sm">Draft version saved.</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          {rule.versions.map((v) => (
            <Card key={v.id} data-testid={`rule-version-${v.version}`}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  v{v.version} · {v.title}
                  <Badge variant={REVIEW_VARIANT[v.reviewStatus]}>{v.reviewStatus.replace(/_/g, " ").toLowerCase()}</Badge>
                  {v.id === rule.currentVersionId && <Badge variant="accent">Current</Badge>}
                </CardTitle>
                <CardDescription>
                  {v.author?.name ? `By ${v.author.name} · ` : ""}{formatDate(v.createdAt)}{v.changeNote && ` · ${v.changeNote}`}
                  {v.reviewedByName && <> · Reviewed by {v.reviewedByName}{v.lastReviewedAt && ` on ${formatDate(v.lastReviewedAt)}`}</>}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm">
                <p>{v.description}</p>
                <p className="text-xs">Source: {v.sourceUrl ? <a href={v.sourceUrl} target="_blank" rel="noreferrer" className="text-accent underline">{v.sourceCitation}</a> : v.sourceCitation} · Effective {formatDate(v.effectiveDate)}</p>
                <details className="text-xs"><summary className="cursor-pointer">Logic</summary>
                  <pre className="mt-2 overflow-x-auto rounded bg-muted p-2">{`applies to: ${v.subjectType}\napplicability: ${json(v.applicability)}\ndeadline: ${json(v.deadlineLogic)}\nrecurrence: ${json(v.recurrence)}\nreminders: ${v.reminderScheduleDays.join(", ")}\nevidence: ${json(v.requiredEvidence)}`}</pre>
                </details>
                {canManage && v.reviewStatus === "DRAFT" && <div><SubmitForReviewButton ruleId={rule.id} versionId={v.id} /></div>}
                {canManage && superAdmin && v.reviewStatus === "PENDING_PROFESSIONAL_REVIEW" && <ApproveForm ruleId={rule.id} versionId={v.id} />}
                {canPreview && (
                  <form className="flex flex-wrap items-end gap-2 border-t pt-3">
                    <input type="hidden" name="preview" value={v.id} />
                    <label className="grid flex-1 gap-1 text-xs">Dry run for customer
                      <NativeSelect name="org" defaultValue={previewId === v.id ? previewOrg ?? "" : ""} required>
                        <option value="" disabled>Choose a customer</option>
                        {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </NativeSelect>
                    </label>
                    <Button type="submit" size="sm" variant="outline">Preview tasks</Button>
                  </form>
                )}
                {preview && previewId === v.id && (
                  <div className="rounded-lg border bg-muted/40 p-3 text-xs" data-testid="rule-preview">
                    <p className="mb-2 font-medium">Would generate {preview.length} task{preview.length === 1 ? "" : "s"} (nothing was written)</p>
                    <ul className="grid gap-1">{preview.map((t) => <li key={t.occurrenceKey}>{t.title} · {TASK_STATUS_LABEL[t.status]} · {t.dueOn ? formatDate(t.dueOn) : "no date"}</li>)}</ul>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
          {canManage && latest && (
            <Card>
              <CardHeader><CardTitle>New version</CardTitle><CardDescription>Starts from the latest version. Saved as a draft; it never reaches customers until approved and the rule is active.</CardDescription></CardHeader>
              <CardContent>
                <NewVersionForm ruleId={rule.id} base={{
                  title: latest.title, description: latest.description, instructions: latest.instructions ?? "", subjectType: latest.subjectType,
                  applicability: json(latest.applicability), deadlineLogic: json(latest.deadlineLogic), recurrence: json(latest.recurrence),
                  requiredEvidence: Array.isArray(latest.requiredEvidence) ? (latest.requiredEvidence as string[]).join(", ") : "", reminderScheduleDays: latest.reminderScheduleDays.join(", "),
                  sourceCitation: latest.sourceCitation, sourceUrl: latest.sourceUrl ?? "", effectiveDate: latest.effectiveDate.toISOString().slice(0, 10),
                }} />
              </CardContent>
            </Card>
          )}
        </div>
        <Card className="content-start">
          <CardHeader><CardTitle className="flex items-center gap-2"><ShieldAlertIcon className="size-4 text-warning" /> Activation</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <p className="text-muted-foreground">Rules generate customer tasks only when active and their current version is professionally approved. Only super administrators can approve or activate.</p>
            {canManage && superAdmin ? <ActivationForm ruleId={rule.id} ruleKey={rule.key} active={rule.isActive} canActivate={current?.reviewStatus === "APPROVED"} /> : <p>{rule.isActive ? "Active" : "Inactive"}</p>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
