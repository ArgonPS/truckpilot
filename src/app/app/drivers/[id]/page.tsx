import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckCircle2Icon, CircleDashedIcon, AlertTriangleIcon, Loader2Icon, InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getDriver } from "@/server/modules/fleet";
import { getDqFile, listDocuments } from "@/server/modules/documents";
import { listTasks } from "@/server/modules/tasks";
import { getEntitlements } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { PageHeader } from "@/components/app/page-header";
import { dateValue, triValue } from "@/components/app/fields";
import { DriverForm } from "@/components/fleet/driver-form";
import { FleetStatusButtons } from "@/components/fleet/status-menu";
import { TaskList } from "@/components/tasks/task-list";
import { DocList } from "@/components/documents/doc-list";
import { DocumentUploader } from "@/components/documents/uploader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Driver" };

const DQ_STATE = {
  on_file: { icon: CheckCircle2Icon, label: "On file", variant: "success" as const, tone: "text-success" },
  missing: { icon: CircleDashedIcon, label: "Not on file", variant: "secondary" as const, tone: "text-muted-foreground" },
  expired: { icon: AlertTriangleIcon, label: "Expired", variant: "destructive" as const, tone: "text-destructive" },
  processing: { icon: Loader2Icon, label: "Scanning", variant: "warning" as const, tone: "text-warning" },
};

export default async function DriverPage({ params, searchParams }: PageProps<"/app/drivers/[id]">) {
  const ctx = await requireOrgContext("drivers:read");
  const { id } = await params;
  const sp = await searchParams;
  const driver = await getDriver(ctx, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!driver) notFound();
  const [ent, tasks, docs] = await Promise.all([
    getEntitlements(ctx.organizationId),
    listTasks(ctx, { driverId: id, view: "open" }),
    ctx.permissions.has("documents:read") ? listDocuments(ctx, { driverId: id }) : Promise.resolve([]),
  ]);
  const hasDq = ent.features.has("feature.dq_files");
  const dq = hasDq ? await getDqFile(ctx, id) : [];
  const canEdit = ctx.permissions.has("drivers:write") && ent.access.canWrite && ent.features.has("feature.fleet");
  const canUpload = ctx.permissions.has("documents:write") && ent.access.canWrite && ent.features.has("feature.documents");
  const onFile = dq.filter((i) => i.state === "on_file").length;
  const vehicle = driver.assignments[0]?.vehicle;

  return (
    <>
      <Link href="/app/drivers" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Drivers</Link>
      <PageHeader
        title={`${driver.firstName} ${driver.lastName}`}
        description={<>{driver.status !== "ACTIVE" && <Badge variant="secondary" className="mr-2">{driver.status === "INACTIVE" ? "Inactive" : "Archived"}</Badge>}{vehicle ? <>Assigned to <Link className="underline" href={`/app/vehicles/${vehicle.id}`}>{vehicle.type === "TRAILER" ? "Trailer" : "Unit"} {vehicle.unitNumber ?? vehicle.make}</Link></> : "No vehicle assigned"}</>}
        actions={canEdit && <FleetStatusButtons kind="driver" id={driver.id} current={driver.status} />}
      />
      {sp.created && <p role="status" className="mb-4 rounded-lg border border-success/30 bg-success-soft p-3 text-sm">Driver added. Reminders for any dates you entered are now scheduled.</p>}

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="grid content-start gap-4 xl:col-span-3">
          <Card id="dq-file">
            <CardHeader>
              <CardTitle>Driver qualification file</CardTitle>
              <CardDescription>{hasDq ? `${onFile} of ${dq.length} items on file. This checklist organizes the records many carriers keep for each driver; it is pending professional review and isn't a statement of legal requirements.` : "Driver file tracking is not on this subscription."}</CardDescription>
            </CardHeader>
            <CardContent>
              {!hasDq ? (
                ctx.permissions.has("billing:manage") && <Link href="/app/billing" className="text-sm text-accent underline">Subscription</Link>
              ) : (
                <>
                <p className="mb-3 text-sm"><Link href={`/app/drivers/${driver.id}/package`} className="text-accent underline">Download the documents on file</Link>. The package is an export of what you stored, not a statement that it meets 49 CFR 391.</p>
                <ul className="divide-y" data-testid="dq-checklist">
                  {dq.map((item) => {
                    const s = DQ_STATE[item.state];
                    return (
                      <li key={item.key} className="grid gap-2 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 gap-2">
                            <s.icon className={`mt-0.5 size-4 shrink-0 ${s.tone} ${item.state === "processing" ? "animate-spin" : ""}`} aria-hidden />
                            <div className="min-w-0">
                              <p className="text-sm font-medium">{item.label}</p>
                              {item.help && <p className="text-xs text-muted-foreground">{item.help}</p>}
                              {item.doc && <Link href={`/app/documents/${item.doc.id}`} className="text-xs text-accent underline">{item.doc.title}{item.doc.expiresOn && ` · expires ${formatDate(item.doc.expiresOn)}`}</Link>}
                            </div>
                          </div>
                          <Badge variant={s.variant}>{s.label}</Badge>
                        </div>
                        {canUpload && item.state !== "on_file" && item.state !== "processing" && (
                          <DocumentUploader compact fixed={{ driverId: driver.id, dqItemKey: item.key, category: item.category, title: `${item.label}: ${driver.firstName} ${driver.lastName}` }} label={`Upload ${item.label.toLowerCase()}`} />
                        )}
                      </li>
                    );
                  })}
                </ul>
                </>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Open tasks</CardTitle></CardHeader>
            <CardContent><TaskList tasks={tasks} empty="No open tasks for this driver." /></CardContent>
          </Card>
          {ctx.permissions.has("documents:read") && (
            <Card>
              <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
              <CardContent className="grid gap-4">
                <DocList docs={docs} empty="No documents linked to this driver yet." />
                {canUpload && <DocumentUploader compact fixed={{ driverId: driver.id }} label="Upload a document for this driver" />}
              </CardContent>
            </Card>
          )}
        </div>
        <Card className="content-start xl:col-span-2">
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <p className="mb-4 flex gap-1.5 text-xs text-muted-foreground"><InfoIcon className="size-3.5 shrink-0" />Saving a license or medical card date updates its reminder. Uploading a license or medical certificate with an expiration date updates these fields too.</p>
            <DriverForm
              driverId={driver.id}
              canEdit={canEdit}
              values={{
                firstName: driver.firstName, lastName: driver.lastName, email: driver.email ?? "", phone: driver.phone ?? "", employmentStatus: driver.employmentStatus,
                employmentStartDate: dateValue(driver.employmentStartDate), licenseClass: driver.licenseClass ?? "", licenseJurisdiction: driver.licenseJurisdiction ?? "",
                licenseExpiresOn: dateValue(driver.licenseExpiresOn), medicalCertExpiresOn: dateValue(driver.medicalCertExpiresOn), cdlRequired: triValue(driver.cdlRequired),
                lastMvrReviewOn: dateValue(driver.lastMvrReviewOn), lastClearinghouseQueryOn: dateValue(driver.lastClearinghouseQueryOn), notes: driver.notes ?? "",
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
