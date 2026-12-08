import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, DownloadIcon, ShieldAlertIcon, ShieldCheckIcon, Loader2Icon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getDocument } from "@/server/modules/documents";
import { NotFoundError } from "@/server/modules/scope";
import { fleetOptions } from "@/server/modules/options";
import { getEntitlements } from "@/server/modules/billing";
import { getSetting } from "@/server/settings";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { formatDate } from "@/lib/format";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import { PageHeader } from "@/components/app/page-header";
import { dateValue } from "@/components/app/fields";
import { DocumentMetaForm } from "@/components/documents/document-meta-form";
import { DocumentUploader } from "@/components/documents/uploader";
import { AiSuggestionCard } from "@/components/documents/ai-suggestion";
import { readSuggestion } from "@/server/modules/document-ai";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Document" };

const fmtSize = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function DocumentPage({ params }: PageProps<"/app/documents/[id]">) {
  const ctx = await requireOrgContext();
  const { id } = await params;
  const doc = await getDocument(ctx, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!doc) notFound();
  const [options, ent, dq] = await Promise.all([fleetOptions(ctx), getEntitlements(ctx.organizationId), getSetting("dq.checklist")]);
  const canEdit = ctx.permissions.has("documents:write") && ent.access.canWrite && ent.features.has("feature.documents");
  const current = doc.versions.find((v) => v.id === doc.currentVersionId) ?? doc.versions[0];
  const href = (inline: boolean, versionId?: string) => `/api/documents/${doc.id}/download?${new URLSearchParams({ ...(inline ? { inline: "1" } : {}), ...(versionId ? { version: versionId } : {}) })}`;
  const suggestion = doc.aiStatus === "READY" ? readSuggestion(doc.extractedData) : null;
  const previewable = current?.scanStatus === "CLEAN" && (current.mimeType === "application/pdf" || (current.mimeType.startsWith("image/") && current.mimeType !== "image/heic"));

  return (
    <>
      <Link href="/app/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Documents</Link>
      <PageHeader
        title={doc.title}
        description={<>{DOCUMENT_CATEGORY_LABELS[doc.category]}{doc.expiresOn && <> · Expires {formatDate(doc.expiresOn)}</>}</>}
        actions={current?.scanStatus === "CLEAN" && <Button variant="outline" asChild><a href={href(false)} data-testid="download-current"><DownloadIcon /> Download</a></Button>}
      />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>Preview</CardTitle></CardHeader>
          <CardContent>
            {!current ? null : current.scanStatus === "INFECTED" ? (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-4 text-sm" data-testid="quarantined"><ShieldAlertIcon className="size-5 shrink-0 text-destructive" />The malware scan flagged this file, so it is quarantined and can&apos;t be opened or downloaded. Upload a clean copy as a new version.</p>
            ) : current.scanStatus !== "CLEAN" ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" />Security scan in progress. Refresh in a minute to preview.</p>
            ) : previewable ? (
              current.mimeType === "application/pdf" ? (
                <iframe src={href(true)} title={`Preview of ${doc.title}`} className="h-[70vh] w-full rounded-lg border bg-muted" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={href(true)} alt={`Preview of ${doc.title}`} className="max-h-[70vh] w-full rounded-lg border object-contain" />
              )
            ) : (
              <p className="text-sm text-muted-foreground">This file type can&apos;t be previewed in the browser. Download it to view.</p>
            )}
            {current?.scanStatus === "CLEAN" && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheckIcon className="size-3.5 text-success" />Scanned {current.scannedAt ? formatDate(current.scannedAt, { dateStyle: "medium", timeStyle: "short" }) : ""}{current.scanner ? ` (${current.scanner})` : ""}. Links expire after 5 minutes.</p>}
          </CardContent>
        </Card>
        <div className="grid content-start gap-4 lg:col-span-2">
          {doc.aiStatus === "READY" && suggestion && (
            <AiSuggestionCard documentId={doc.id} s={suggestion.suggestion} isTestData={suggestion.isTestData} canEdit={canEdit && ent.features.has("feature.ai_documents")} />
          )}
          {doc.aiStatus === "PENDING" && <p className="text-xs text-muted-foreground" data-testid="ai-pending">Suggested details are being prepared. Refresh in a moment.</p>}
          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardContent>
              <DocumentMetaForm
                canEdit={canEdit}
                drivers={options.drivers}
                vehicles={options.vehicles}
                dqItems={dq.map((i) => ({ id: i.key, label: i.label }))}
                doc={{ id: doc.id, title: doc.title, category: doc.category, description: doc.description, expiresOn: dateValue(doc.expiresOn), driverId: doc.driverId, vehicleId: doc.vehicleId, dqItemKey: doc.dqItemKey }}
              />
            </CardContent>
          </Card>
          {doc.taskLinks.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Evidence for</CardTitle></CardHeader>
              <CardContent>
                <ul className="grid gap-2 text-sm">
                  {doc.taskLinks.map((l) => (
                    <li key={l.task.id} className="flex items-center justify-between gap-2">
                      <Link href={`/app/compliance/${l.task.id}`} className="truncate hover:underline">{l.task.title}</Link>
                      <Badge variant={TASK_STATUS_VARIANT[l.task.status]}>{TASK_STATUS_LABEL[l.task.status]}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Version history</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <Table data-testid="versions-table">
            <TableHeader>
              <TableRow><TableHead>Version</TableHead><TableHead>File</TableHead><TableHead className="hidden sm:table-cell">Uploaded</TableHead><TableHead>Scan</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {doc.versions.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>v{v.versionNumber}{v.id === doc.currentVersionId && <Badge variant="accent" className="ml-2">Current</Badge>}</TableCell>
                  <TableCell className="max-w-[14rem] truncate">{v.fileName} <span className="text-xs text-muted-foreground">· {fmtSize(v.sizeBytes)}</span></TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{formatDate(v.createdAt, { dateStyle: "medium", timeStyle: "short" })}{v.uploadedBy && ` · ${v.uploadedBy.name}`}</TableCell>
                  <TableCell><Badge variant={v.scanStatus === "CLEAN" ? "success" : v.scanStatus === "INFECTED" ? "destructive" : "warning"}>{v.scanStatus === "CLEAN" ? "Clean" : v.scanStatus === "INFECTED" ? "Blocked" : v.scanStatus === "FAILED" ? "Retrying" : "Scanning"}</Badge></TableCell>
                  <TableCell className="text-right">{v.scanStatus === "CLEAN" && <a href={href(false, v.id)} className="text-sm text-accent underline">Download</a>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {canEdit && <DocumentUploader compact fixed={{ documentId: doc.id }} label="Upload a new version (drag a file here or click)" />}
        </CardContent>
      </Card>
    </>
  );
}
