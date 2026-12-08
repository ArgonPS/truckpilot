import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { AUDIT_DISCLAIMER, effectiveStatus, getAuditPrep, itemUploadTargets, linkableDocuments } from "@/server/modules/audit-prep";
import { getEntitlements } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { PageHeader } from "@/components/app/page-header";
import { AuditItemActions, ArchiveAuditButton } from "@/components/audit/audit-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Audit workspace" };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" | "secondary" }> = {
  MET: { label: "On file", variant: "success" },
  MISSING: { label: "Missing", variant: "outline" },
  EXPIRED: { label: "Expired", variant: "destructive" },
  PENDING: { label: "Scan pending", variant: "warning" },
  NOT_APPLICABLE: { label: "Not applicable", variant: "secondary" },
};

export default async function AuditWorkspacePage({ params }: PageProps<"/app/audit-center/[id]">) {
  const { id } = await params;
  const ctx = await requireOrgContext("audit:prepare");
  let data;
  try {
    data = await getAuditPrep(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const ent = await getEntitlements(ctx.organizationId);
  const canEdit = ent.access.canWrite;
  const allItems = data.sections.flatMap((s) => s.items);
  const [targets, linkable] = canEdit ? await Promise.all([itemUploadTargets(allItems), linkableDocuments(ctx)]) : [new Map(), []];
  const { prep, counts, total } = data;
  return (
    <>
      <PageHeader title={prep.title} description={`${total} items · last checked ${prep.lastEvaluatedAt ? formatDate(prep.lastEvaluatedAt, { dateStyle: "medium", timeStyle: "short" }) : "never"}`}
        actions={<>
          {canEdit && <ArchiveAuditButton prepId={prep.id} />}
          <Button asChild><a href={`/api/audit/${prep.id}/package`} data-testid="download-package"><DownloadIcon /> Download package</a></Button>
        </>} />
      <p className="mb-4 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">{AUDIT_DISCLAIMER}</p>
      <Card className="mb-6">
        <CardContent className="grid gap-3 pt-6">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-medium">Records gathered</p>
            <p className="text-2xl font-bold" data-testid="audit-readiness">{prep.readinessPercent}%</p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={prep.readinessPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Records gathered">
            <div className="h-full bg-accent" style={{ width: `${prep.readinessPercent}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">{counts.MET} on file · {counts.MISSING} missing · {counts.EXPIRED} expired · {counts.PENDING} scan pending · {counts.NOT_APPLICABLE} not applicable. This measures how many checklist records you have gathered, not compliance.</p>
        </CardContent>
      </Card>
      <div className="grid gap-6">
        {data.sections.map((s) => (
          <Card key={s.name}>
            <CardHeader><CardTitle>{s.name}</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              {s.items.map((i) => {
                const st = STATUS[effectiveStatus(i)];
                const t = targets.get(i.id);
                return (
                  <details key={i.id} className="rounded-lg border p-3" data-testid={`audit-item-${i.key}`}>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                      <Badge variant={st.variant}>{st.label}</Badge>
                      <span className="font-medium">{i.subjectLabel ? `${i.subjectLabel}: ` : ""}{i.label}</span>
                      {i.document && <span className="text-xs text-muted-foreground">· {i.document.title}{i.document.expiresOn ? ` · expires ${formatDate(i.document.expiresOn)}` : ""}</span>}
                      {i.note && <span className="text-xs text-muted-foreground">· {i.note}</span>}
                    </summary>
                    {canEdit && (
                      <div className="mt-3">
                        <AuditItemActions prepId={prep.id} item={i} upload={t?.upload ?? null} linkable={t?.linked ? linkable : null} linkedId={i.documentId} />
                      </div>
                    )}
                  </details>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
