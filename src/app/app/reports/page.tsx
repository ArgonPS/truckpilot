import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getComplianceReport } from "@/server/modules/reports";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { PrintButton } from "@/components/app/print-button";
import { Expiry } from "@/components/app/expiry";
import { TaskList } from "@/components/tasks/task-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Reports" };

const EXPORT_LABELS = { tasks: "Tasks", drivers: "Drivers", vehicles: "Vehicles", documents: "Document index", maintenance: "Maintenance log" } as const;

export default async function ReportsPage() {
  const ctx = await requireOrgContext("reports:generate");
  const r = await getComplianceReport(ctx);
  const exports = Object.entries(EXPORT_LABELS).filter(([k]) => (k === "drivers" ? ctx.permissions.has("drivers:read") : k === "vehicles" || k === "maintenance" ? ctx.permissions.has("vehicles:read") : true));
  return (
    <>
      <PageHeader
        title="Compliance report"
        description={<>{r.org.name}{r.org.usdotNumber && ` · USDOT ${r.org.usdotNumber}`} · Generated {formatDate(r.generatedAt, { dateStyle: "medium", timeStyle: "short" })}</>}
        actions={<PrintButton />}
      />
      <p className="mb-4 flex gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground print:border-0 print:p-0">
        <InfoIcon className="mt-0.5 size-4 shrink-0" />
        This report summarizes checklist completion and the records you keep in TruckPilot Pro. It is not a safety rating, an audit result or a statement of regulatory compliance. TruckPilot Pro is an independent company and is not affiliated with FMCSA, USDOT or any government agency.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="report-summary">
        {[
          { label: "Checklist completion", value: r.readiness.percent === null ? "—" : `${r.readiness.percent}%`, sub: `${r.readiness.completed} of ${r.readiness.applicable} tasks` },
          { label: "Overdue", value: r.overdue.length, sub: "Past their due date" },
          { label: "Due in 90 days", value: r.upcoming.length, sub: "Open tasks with a date" },
          { label: "Completed (30 days)", value: r.completed30, sub: "Tasks marked complete" },
        ].map((s) => (
          <Card key={s.label}><CardContent className="pt-5"><p className="text-sm text-muted-foreground">{s.label}</p><p className="text-2xl font-bold text-primary">{s.value}</p><p className="text-xs text-muted-foreground">{s.sub}</p></CardContent></Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>By area</CardTitle></CardHeader>
          <CardContent>
            {r.areas.length === 0 ? <p className="text-sm text-muted-foreground">No tasks yet.</p> : (
              <ul className="grid gap-3">
                {r.areas.map((a) => {
                  const pct = a.total ? Math.round((a.completed / a.total) * 100) : 0;
                  return (
                    <li key={a.area} className="text-sm">
                      <div className="mb-1 flex justify-between"><span>{a.area}</span><span className="text-muted-foreground">{a.completed}/{a.total}</span></div>
                      <div className="h-2 rounded-full bg-muted" role="progressbar" aria-label={a.area} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Overdue</CardTitle></CardHeader>
          <CardContent><TaskList tasks={r.overdue.map((t) => ({ ...t, status: t.status }))} empty="Nothing overdue." /></CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Coming up in the next 90 days</CardTitle></CardHeader>
        <CardContent><TaskList tasks={r.upcoming} empty="Nothing scheduled." /></CardContent>
      </Card>

      {r.drivers.length > 0 && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Drivers</CardTitle></CardHeader>
          <Table>
            <TableHeader><TableRow><TableHead>Driver</TableHead><TableHead>License</TableHead><TableHead>Medical card</TableHead><TableHead>Driver file items</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.drivers.map((d) => (
                <TableRow key={d.id}>
                  <TableCell><Link href={`/app/drivers/${d.id}`} className="hover:underline">{d.name}</Link></TableCell>
                  <TableCell><Expiry date={d.licenseExpiresOn} /></TableCell>
                  <TableCell><Expiry date={d.medicalCertExpiresOn} /></TableCell>
                  <TableCell>{d.dqOnFile} of {d.dqTotal}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {r.vehicles.length > 0 && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Vehicles</CardTitle></CardHeader>
          <Table>
            <TableHeader><TableRow><TableHead>Unit</TableHead><TableHead>Registration</TableHead><TableHead>Inspection due</TableHead><TableHead>Insurance</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.vehicles.map((v) => (
                <TableRow key={v.id}>
                  <TableCell><Link href={`/app/vehicles/${v.id}`} className="hover:underline">{v.type === "TRAILER" ? "Trailer" : "Unit"} {v.unit}</Link></TableCell>
                  <TableCell><Expiry date={v.registrationExpiresOn} /></TableCell>
                  <TableCell><Expiry date={v.inspectionExpiresOn} /></TableCell>
                  <TableCell><Expiry date={v.insuranceExpiresOn} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Card className="mt-4">
        <CardHeader><CardTitle>Documents expiring within 60 days</CardTitle></CardHeader>
        <CardContent>
          {r.docsExpiring.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
            <ul className="divide-y text-sm">
              {r.docsExpiring.map((d) => <li key={d.id} className="flex justify-between gap-3 py-2"><Link href={`/app/documents/${d.id}`} className="truncate hover:underline">{d.title} <span className="text-muted-foreground">· {d.categoryLabel}</span></Link><Expiry date={d.expiresOn} /></li>)}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4 print:hidden">
        <CardHeader><CardTitle>Export your records</CardTitle></CardHeader>
        <CardContent>
          <p className="mb-3 text-sm text-muted-foreground">Download spreadsheets (CSV) of your records. Exports stay available even if your subscription ends, for the retention period in our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
          <div className="flex flex-wrap gap-2" data-testid="exports">
            {exports.map(([k, label]) => <Button key={k} variant="outline" size="sm" asChild><a href={`/api/reports/export/${k}`}><DownloadIcon /> {label}</a></Button>)}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
