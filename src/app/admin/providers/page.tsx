import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { getProviderDashboard } from "@/server/modules/admin-analytics";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Carrier data providers" };

export default async function ProvidersPage() {
  const staff = await requireStaff("admin:analytics:read");
  const d = await getProviderDashboard(staff);
  return (
    <>
      <PageHeader title="Carrier data providers" description="USDOT lookup chain: order, health, success rates and response times. Change order and kill switches in Settings." />
      <Card>
        <CardHeader><CardTitle>Lookup chain</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Provider</TableHead><TableHead>Status</TableHead><TableHead>Circuit</TableHead><TableHead>Last success</TableHead><TableHead>Last error</TableHead></TableRow></TableHeader>
            <TableBody>
              {d.providers.map((p) => (
                <TableRow key={p.name} data-testid={`provider-${p.name}`}>
                  <TableCell>{p.position >= 0 ? p.position + 1 : "—"}</TableCell>
                  <TableCell><span className="font-medium">{p.label}</span> <span className="font-mono text-xs text-muted-foreground">{p.name}</span></TableCell>
                  <TableCell>
                    {!p.enabledByEnv ? <Badge variant="outline">Not configured</Badge> : p.disabledByAdmin ? <Badge variant="warning">Disabled</Badge> : <Badge variant="success">Enabled</Badge>}
                    {p.name === "mock" && <Badge variant="test" className="ml-1">Dev only</Badge>}
                  </TableCell>
                  <TableCell>{p.health?.circuitOpen ? <Badge variant="destructive">Open</Badge> : "Closed"}</TableCell>
                  <TableCell>{p.health?.lastSuccessAt ? formatDate(new Date(p.health.lastSuccessAt), { dateStyle: "short", timeStyle: "short" }) : "—"}</TableCell>
                  <TableCell>{p.health?.lastError ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">Circuit and last-success values are per server instance. Timeout {d.tuning.timeoutMs} ms · {d.tuning.retries} retr{d.tuning.retries === 1 ? "y" : "ies"} · cache {d.tuning.cacheTtlHours} h · {d.tuning.perProviderPerMinute}/min per provider.</p>
        </CardContent>
      </Card>

      {(["last24h", "last7d"] as const).map((k) => (
        <Card key={k} className="mt-4">
          <CardHeader><CardTitle>Lookups, {k === "last24h" ? "last 24 hours" : "last 7 days"}</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            {d[k].length === 0 ? <p className="text-sm text-muted-foreground">No lookups yet.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Provider</TableHead><TableHead className="text-right">Found</TableHead><TableHead className="text-right">Not found</TableHead><TableHead className="text-right">Unavailable</TableHead><TableHead className="text-right">Cache hits</TableHead><TableHead className="text-right">Success rate</TableHead><TableHead className="text-right">Avg / max ms</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d[k].map((r) => (
                    <TableRow key={r.provider}><TableCell>{r.provider}</TableCell><TableCell className="text-right">{r.found}</TableCell><TableCell className="text-right">{r.notFound}</TableCell><TableCell className="text-right">{r.unavailable}</TableCell><TableCell className="text-right">{r.cacheHits}</TableCell><TableCell className="text-right">{r.successRate === null ? "—" : `${r.successRate}%`}</TableCell><TableCell className="text-right tabular-nums">{r.avgLatencyMs} / {r.maxLatencyMs}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ))}

      <Card className="mt-4">
        <CardHeader><CardTitle>Local census imports</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <p className="mb-2 text-sm">{d.localRecords.toLocaleString()} carrier records stored locally.</p>
          {d.imports.length === 0 ? <p className="text-sm text-muted-foreground">No imports yet. Run <code className="font-mono">pnpm carriers:import</code> (see docs/DEPLOYMENT.md).</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Mode</TableHead><TableHead>Status</TableHead><TableHead>Published</TableHead><TableHead className="text-right">Read / applied / rejected / removed</TableHead><TableHead>Error</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.imports.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{formatDate(i.startedAt, { dateStyle: "short", timeStyle: "short" })}{i.isCurrent && <Badge variant="success" className="ml-1">Current</Badge>}</TableCell>
                    <TableCell>{i.mode}</TableCell>
                    <TableCell><Badge variant={i.status === "SUCCEEDED" ? "success" : i.status === "FAILED" ? "destructive" : "outline"}>{i.status}</Badge></TableCell>
                    <TableCell>{i.sourcePublishedAt ? formatDate(i.sourcePublishedAt, { dateStyle: "medium" }) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{i.rowsRead} / {i.rowsApplied} / {i.rowsRejected} / {i.rowsRemoved}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs">{i.error ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
