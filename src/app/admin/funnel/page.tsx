import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { getAttributionReport, getBillingHealth, getFunnelReport } from "@/server/modules/admin-analytics";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCents } from "@/lib/format";

export const metadata: Metadata = { title: "Funnel & attribution" };

export default async function FunnelPage() {
  const staff = await requireStaff("admin:analytics:read");
  const [f, a, b] = await Promise.all([
    getFunnelReport(staff, 30),
    getAttributionReport(staff, 90),
    staff.permissions.has("admin:billing:read") ? getBillingHealth(staff, 30) : null,
  ]);
  return (
    <>
      <PageHeader title="Funnel & attribution" description="First-party events recorded by the server. Live (real money) and test-mode payments are counted separately." />
      <Card>
        <CardHeader><CardTitle>Acquisition funnel (last {f.days} days)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Step</TableHead><TableHead className="text-right">Count</TableHead><TableHead className="text-right">Test-mode payments</TableHead><TableHead className="text-right">Step conversion</TableHead><TableHead className="text-right">Value (live)</TableHead></TableRow></TableHeader>
            <TableBody>
              {f.steps.map((s) => (
                <TableRow key={s.key} data-testid={`funnel-${s.key}`}>
                  <TableCell>{s.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.key === "first_payment" ? s.live : s.live + s.test}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{s.key === "first_payment" ? s.test : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{"rate" in s && s.rate !== null && s.rate !== undefined ? `${s.rate}%` : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.liveValueCents ? formatCents(s.liveValueCents) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">&quot;First payment&quot; counts real (live) payments only; Stripe test-mode payments are shown separately. Step conversion includes test-mode activity. Assessments abandoned (idle over 24h): {f.abandonment}.</p>
        </CardContent>
      </Card>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[["Renewals", f.counts.renewal], ["Failed payments", f.counts.payment_failed], ["Refunds", f.counts.refund], ["Cancellations", f.counts.cancellation]].map(([label, c]) => {
          const v = c as (typeof f.counts)[string];
          return (
            <Card key={label as string}>
              <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">{label as string} (30d)</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold text-primary">{v.live}</p><p className="text-xs text-muted-foreground">{v.test} in test mode</p></CardContent>
            </Card>
          );
        })}
      </div>

      {b && (
        <p className="mt-4 text-sm text-muted-foreground">Billing health: {b.pastDue} subscriptions past due · {b.webhookFailures} webhook events failed (Stripe retries automatically) · {formatCents(b.refundsCents)} refunded in 30 days.</p>
      )}

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        {(["firstTouch", "lastTouch"] as const).map((k) => (
          <Card key={k}>
            <CardHeader><CardTitle>{k === "firstTouch" ? "First-touch" : "Last-touch"} attribution (90 days)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              {a[k].length === 0 ? <p className="text-sm text-muted-foreground">No attributed registrations yet.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Source</TableHead><TableHead>Campaign</TableHead><TableHead className="text-right">Signups</TableHead><TableHead className="text-right">Paying</TableHead><TableHead className="text-right">Live revenue</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {a[k].map((r) => (
                      <TableRow key={`${r.source}|${r.campaign}`}><TableCell>{r.source}</TableCell><TableCell>{r.campaign}</TableCell><TableCell className="text-right">{r.registrations}</TableCell><TableCell className="text-right">{r.paying}</TableCell><TableCell className="text-right">{formatCents(r.liveRevenueCents)}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>Top landing pages (first touch)</CardTitle></CardHeader>
        <CardContent>
          {a.landingPages.length === 0 ? <p className="text-sm text-muted-foreground">No data yet.</p> : (
            <ul className="grid gap-1 text-sm">{a.landingPages.map(([p, n]) => <li key={p} className="flex justify-between"><span className="font-mono">{p}</span><span>{n}</span></li>)}</ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
