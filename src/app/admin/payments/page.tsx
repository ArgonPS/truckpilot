import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { listPaymentsForAdmin } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCents, formatDate } from "@/lib/format";
import { RefundForm } from "./refund-form";

export const metadata: Metadata = { title: "Payments" };

export default async function AdminPaymentsPage() {
  const staff = await requireStaff("admin:billing:read");
  const payments = await listPaymentsForAdmin(staff);
  const canRefund = staff.permissions.has("admin:billing:refund");
  return (
    <>
      <PageHeader title="Payments" description="Ledger of payments recorded from verified Stripe webhooks. Refunds go through Stripe and are audited." />
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Kind</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead>Refunds</TableHead>{canRefund && <TableHead />}</TableRow></TableHeader>
          <TableBody>
            {payments.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">No payments yet.</TableCell></TableRow>}
            {payments.map((p) => {
              const refundable = p.amountCents - Math.max(p.refundedCents, p.refunds.filter((r) => r.status === "PENDING" || r.status === "SUCCEEDED").reduce((s, r) => s + r.amountCents, 0));
              return (
                <TableRow key={p.id}>
                  <TableCell>{formatDate(p.occurredAt, { dateStyle: "medium" })}</TableCell>
                  <TableCell>{p.organization.name}</TableCell>
                  <TableCell>{p.kind}{!p.livemode && <Badge variant="test" className="ml-1">Test</Badge>}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(p.amountCents)}</TableCell>
                  <TableCell><Badge variant="outline">{p.status}</Badge></TableCell>
                  <TableCell className="text-xs">{p.refunds.map((r) => <div key={r.id}>{formatCents(r.amountCents)} · {r.status}</div>)}</TableCell>
                  {canRefund && <TableCell>{(p.status === "SUCCEEDED" || p.status === "PARTIALLY_REFUNDED") && refundable > 0 && p.stripePaymentIntentId ? <RefundForm paymentTransactionId={p.id} maxDollars={(refundable / 100).toFixed(2)} /> : null}</TableCell>}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
