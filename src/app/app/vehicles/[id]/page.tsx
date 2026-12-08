import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getVehicle } from "@/server/modules/fleet";
import { listDocuments } from "@/server/modules/documents";
import { listTasks } from "@/server/modules/tasks";
import { getEntitlements } from "@/server/modules/billing";
import { fleetOptions, vehicleLabel } from "@/server/modules/options";
import { NotFoundError } from "@/server/modules/scope";
import { formatCents, formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { dateValue, triValue } from "@/components/app/fields";
import { AssignDriverForm, DeleteMaintenanceButton, InspectionForm, MaintenanceForm, VehicleForm } from "@/components/fleet/vehicle-forms";
import { FleetStatusButtons } from "@/components/fleet/status-menu";
import { TaskList } from "@/components/tasks/task-list";
import { DocList } from "@/components/documents/doc-list";
import { DocumentUploader } from "@/components/documents/uploader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Vehicle" };

const INSPECTION: Record<string, string> = { annual_periodic: "Annual / periodic", roadside: "Roadside", pre_trip: "Pre-trip", post_trip: "Post-trip", other: "Other" };
const RESULT: Record<string, { label: string; variant: "success" | "warning" | "destructive" }> = {
  passed: { label: "Passed", variant: "success" }, passed_with_defects: { label: "Defects noted", variant: "warning" },
  failed: { label: "Failed", variant: "destructive" }, out_of_service: { label: "Out of service", variant: "destructive" },
};
const MAINT: Record<string, string> = { preventive: "Preventive", oil: "Oil change", tires: "Tires", brakes: "Brakes", lights: "Lights", repair: "Repair", other: "Other" };

export default async function VehiclePage({ params, searchParams }: PageProps<"/app/vehicles/[id]">) {
  const ctx = await requireOrgContext("vehicles:read");
  const { id } = await params;
  const sp = await searchParams;
  const v = await getVehicle(ctx, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!v) notFound();
  const [ent, tasks, docs, options] = await Promise.all([
    getEntitlements(ctx.organizationId),
    listTasks(ctx, { vehicleId: id, view: "open" }),
    ctx.permissions.has("documents:read") ? listDocuments(ctx, { vehicleId: id }) : Promise.resolve([]),
    fleetOptions(ctx),
  ]);
  const canEdit = ctx.permissions.has("vehicles:write") && ent.access.canWrite && ent.features.has("feature.fleet");
  const canUpload = ctx.permissions.has("documents:write") && ent.access.canWrite && ent.features.has("feature.documents");
  const assigned = v.assignments[0]?.driver;

  return (
    <>
      <Link href="/app/vehicles" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Vehicles</Link>
      <PageHeader
        title={vehicleLabel(v)}
        description={<>{[v.year, v.make, v.model].filter(Boolean).join(" ") || "Vehicle"}{v.vin && <> · VIN {v.vin}</>}{v.status !== "ACTIVE" && <Badge variant="secondary" className="ml-2">{v.status.replace(/_/g, " ").toLowerCase()}</Badge>}</>}
        actions={canEdit && <FleetStatusButtons kind="vehicle" id={v.id} current={v.status} />}
      />
      {sp.created && <p role="status" className="mb-4 rounded-lg border border-success/30 bg-success-soft p-3 text-sm">Vehicle added. Reminders for any dates you entered are now scheduled.</p>}
      <div className="grid gap-4 xl:grid-cols-5">
        <div className="grid content-start gap-4 xl:col-span-3">
          {v.type !== "TRAILER" && ctx.permissions.has("drivers:read") && (
            <Card>
              <CardHeader><CardTitle>Driver</CardTitle></CardHeader>
              <CardContent>
                {canEdit ? <AssignDriverForm vehicleId={v.id} drivers={options.drivers} current={assigned?.id ?? ""} /> : <p className="text-sm">{assigned ? `${assigned.firstName} ${assigned.lastName}` : "Unassigned"}</p>}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Open tasks</CardTitle></CardHeader>
            <CardContent><TaskList tasks={tasks} empty="No open tasks for this unit." /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Maintenance</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              {v.maintenanceRecords.length === 0 ? <p className="text-sm text-muted-foreground">No maintenance logged yet.</p> : (
                <Table data-testid="maintenance-table">
                  <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Work</TableHead><TableHead className="hidden sm:table-cell">Cost</TableHead><TableHead className="hidden md:table-cell">Next due</TableHead>{canEdit && <TableHead />}</TableRow></TableHeader>
                  <TableBody>
                    {v.maintenanceRecords.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="whitespace-nowrap">{formatDate(m.performedOn)}</TableCell>
                        <TableCell><span className="font-medium">{MAINT[m.category] ?? m.category}</span><p className="text-xs text-muted-foreground">{m.description}{m.vendor && ` · ${m.vendor}`}{m.odometerMiles && ` · ${m.odometerMiles.toLocaleString()} mi`}</p></TableCell>
                        <TableCell className="hidden sm:table-cell">{m.costCents != null ? formatCents(m.costCents) : "—"}</TableCell>
                        <TableCell className="hidden md:table-cell">{m.nextDueOn ? formatDate(m.nextDueOn) : "—"}</TableCell>
                        {canEdit && <TableCell className="text-right"><DeleteMaintenanceButton vehicleId={v.id} recordId={m.id} /></TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {canEdit && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Log maintenance</summary><div className="mt-3"><MaintenanceForm vehicleId={v.id} /></div></details>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Inspections</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              {v.inspectionRecords.length === 0 ? <p className="text-sm text-muted-foreground">No inspections recorded yet.</p> : (
                <Table data-testid="inspection-table">
                  <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Inspection</TableHead><TableHead>Result</TableHead><TableHead className="hidden md:table-cell">Notes</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {v.inspectionRecords.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap">{formatDate(r.inspectedOn)}</TableCell>
                        <TableCell>{INSPECTION[r.kind] ?? r.kind}{r.inspectorName && <p className="text-xs text-muted-foreground">{r.inspectorName}</p>}</TableCell>
                        <TableCell>{r.result ? <Badge variant={RESULT[r.result]?.variant ?? "secondary"}>{RESULT[r.result]?.label ?? r.result}</Badge> : "—"}</TableCell>
                        <TableCell className="hidden max-w-xs truncate md:table-cell">{r.notes ?? ""}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {canEdit && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Record an inspection</summary><div className="mt-3"><InspectionForm vehicleId={v.id} /></div></details>}
            </CardContent>
          </Card>
          {ctx.permissions.has("documents:read") && (
            <Card>
              <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
              <CardContent className="grid gap-4">
                <DocList docs={docs} empty="No documents linked to this unit yet." />
                {canUpload && <DocumentUploader compact fixed={{ vehicleId: v.id }} label="Upload a registration, insurance card or inspection report" />}
              </CardContent>
            </Card>
          )}
        </div>
        <Card className="content-start xl:col-span-2">
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <VehicleForm
              vehicleId={v.id}
              canEdit={canEdit}
              values={{
                type: v.type, unitNumber: v.unitNumber ?? "", vin: v.vin ?? "", make: v.make ?? "", model: v.model ?? "", year: v.year?.toString() ?? "",
                registrationJurisdiction: v.registrationJurisdiction ?? "", licensePlate: v.licensePlate ?? "", registrationExpiresOn: dateValue(v.registrationExpiresOn),
                inspectionExpiresOn: dateValue(v.inspectionExpiresOn), insuranceExpiresOn: dateValue(v.insuranceExpiresOn), odometerMiles: v.odometerMiles?.toString() ?? "",
                gvwrPounds: v.gvwrPounds?.toString() ?? "", iftaQualified: triValue(v.iftaQualified), irpApportioned: triValue(v.irpApportioned), notes: v.notes ?? "",
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
