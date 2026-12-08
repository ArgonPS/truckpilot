import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { getAdminOverview } from "@/server/modules/admin";
import { formatCents } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app/page-header";
import { PlanRevenueChart } from "@/components/admin/plan-revenue-chart";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  const staff = await requireStaff();
  if (!staff.permissions.has("admin:analytics:read")) {
    return <PageHeader title={`Welcome, ${staff.name.split(" ")[0]}`} description="Use the navigation to get to your work queues." />;
  }
  const m = await getAdminOverview(staff);
  const tiles = [
    ["Monthly recurring revenue", formatCents(m.mrrCents, { showZeroCents: true })],
    ["Annual run rate", formatCents(m.arrCents)],
    ["Active subscribers", m.activeSubscribers],
    ["Avg. revenue / account", formatCents(m.arpaCents, { showZeroCents: true })],
    ["Registered organizations", m.totalOrganizations],
    ["New organizations (30d)", m.newOrganizations30d],
    ["Cancellations (30d)", m.cancellations30d],
    ["Failed payments (30d)", m.failedPayments30d],
    ["Refunded (30d)", formatCents(m.refundedCents30d)],
    ["Open support tickets", m.openTickets],
  ] as const;
  return (
    <>
      <PageHeader title="Business overview" description="Computed from subscription records. Until payments are connected, demo data reflects seeded synthetic subscriptions." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {tiles.map(([label, value]) => (
          <Card key={label}><CardHeader><CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-primary">{value}</p></CardContent></Card>
        ))}
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>Subscription revenue by plan (MRR)</CardTitle></CardHeader>
        <CardContent><PlanRevenueChart data={m.byPlan.map((p) => ({ plan: p.plan, mrr: p.mrrCents / 100, subscribers: p.subscribers }))} /></CardContent>
      </Card>
      <p className="mt-4 text-xs text-muted-foreground">CAC, LTV, ROAS, cohort retention, affiliate and service revenue arrive with billing (Phase 2) and analytics (Phase 4).</p>
    </>
  );
}
