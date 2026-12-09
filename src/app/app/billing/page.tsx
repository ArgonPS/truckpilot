import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgContext } from "@/server/auth/session";
import { getBillingOverview, recurringDisclosure, resolvePriceId } from "@/server/modules/billing";
import { getFleetUsage } from "@/server/modules/fleet-billing";
import { getPaymentProvider } from "@/server/providers/payments";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCents, formatDate } from "@/lib/format";
import { CheckoutPlanCard, CurrentPlanActions, ChangePlanButton } from "./billing-client";

export const metadata: Metadata = { title: "Billing" };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  ACTIVE: { label: "Active", variant: "success" }, TRIALING: { label: "Trial", variant: "success" }, PAST_DUE: { label: "Payment past due", variant: "warning" },
  CANCELED: { label: "Canceled", variant: "outline" }, UNPAID: { label: "Unpaid", variant: "destructive" }, INCOMPLETE: { label: "Incomplete", variant: "outline" }, PAUSED: { label: "Paused", variant: "outline" },
};
const PAY: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  SUCCEEDED: { label: "Paid", variant: "success" }, FAILED: { label: "Failed", variant: "destructive" }, PENDING: { label: "Pending", variant: "outline" },
  REFUNDED: { label: "Refunded", variant: "outline" }, PARTIALLY_REFUNDED: { label: "Partly refunded", variant: "warning" }, DISPUTED: { label: "Disputed", variant: "warning" },
};

export default async function BillingPage({ searchParams }: PageProps<"/app/billing">) {
  const ctx = await requireOrgContext("billing:read");
  const sp = await searchParams;
  const preferred = typeof sp.plan === "string" ? sp.plan : null;
  const [data, provider, usage] = await Promise.all([getBillingOverview(ctx), getPaymentProvider(), getFleetUsage(ctx.organizationId)]);
  const canManage = ctx.permissions.has("billing:manage");
  const sub = data.subscription;
  const purchasable = data.plans.filter((p) => p.isPurchasable);
  const annualOffered = purchasable.some((p) => p.annualPriceCents != null);
  const interval = annualOffered && sp.interval === "year" ? "year" : "month";
  const paymentsReady = provider.name !== "disabled";

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Billing" description="Your plan, payment method, invoices and payment history." />
      {provider.name === "stripe" && !provider.livemode && (
        <p className="mb-4 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm" data-testid="test-mode-banner">
          <Badge variant="test" className="mr-2">Test mode</Badge> Payments use Stripe test mode. No real cards are charged.
        </p>
      )}
      {sp.canceled === "1" && <p className="mb-4 rounded-lg border bg-muted/50 p-3 text-sm" role="status">Checkout was canceled. Nothing was charged.</p>}

      {sub ? (
        <section className="rounded-2xl border bg-card p-6" data-testid="current-plan">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-primary">{sub.plan.name}</h2>
            <Badge variant={STATUS[sub.status]?.variant ?? "outline"}>{STATUS[sub.status]?.label ?? sub.status}</Badge>
            {sub.cancelAtPeriodEnd && <Badge variant="warning">Ends {sub.currentPeriodEnd ? formatDate(sub.currentPeriodEnd, { dateStyle: "medium" }) : "at period end"}</Badge>}
          </div>
          <p className="mt-2 text-sm">
            {formatCents(sub.unitPriceCents)} per {sub.interval === "YEAR" ? "year" : "month"} (USD).{" "}
            {sub.currentPeriodEnd && !sub.cancelAtPeriodEnd && <>Next charge on {formatDate(sub.currentPeriodEnd, { dateStyle: "medium" })}.</>}
            {sub.cancelAtPeriodEnd && <>You won&apos;t be charged again. Access continues until the end of the period.</>}
          </p>
          {usage && (
            <div className="mt-4 grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2" data-testid="fleet-usage">
              {(["vehicles", "drivers"] as const).map((k) => {
                const u = usage[k];
                const cap = u.billable ? u.max : u.included + u.granted;
                return (
                  <div key={k}>
                    <p className="font-medium capitalize">{k}: {u.count} active{cap !== null ? ` of ${cap} allowed` : ""}</p>
                    <p className="text-xs text-muted-foreground">
                      {u.included} included{u.billable ? `, then ${formatCents(u.unitCents)}/mo each` : ""}.
                      {u.extras > 0 && ` ${u.extras} extra ${u.extras === 1 ? k.slice(0, -1) : k} billed.`}
                      {!u.billable && cap !== null && u.count > cap && " You're over your plan's limit. Upgrade to keep adding."}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
          {sub.status === "PAST_DUE" && <p className="mt-2 text-sm text-warning">Your last payment didn&apos;t go through. Stripe will retry automatically; update your payment method to avoid interruption.</p>}
          {canManage && <CurrentPlanActions cancelAtPeriodEnd={sub.cancelAtPeriodEnd} hasCustomer={Boolean(data.org.stripeCustomerId)} paymentsReady={paymentsReady} />}
          {canManage && paymentsReady && purchasable.length > 1 && (
            <div className="mt-6 border-t pt-4">
              <h3 className="text-sm font-semibold">Change plan</h3>
              <p className="text-xs text-muted-foreground">Changes take effect immediately. Stripe prorates the difference on your next invoice.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {purchasable.filter((p) => p.id !== sub.planId && resolvePriceId(p, sub.interval === "YEAR" ? "year" : "month")).map((p) => {
                  const iv = sub.interval === "YEAR" ? "year" : "month";
                  const amount = iv === "year" ? p.annualPriceCents ?? p.monthlyPriceCents : p.monthlyPriceCents;
                  return <ChangePlanButton key={p.id} planKey={p.key} planName={p.name} interval={iv} disclosure={recurringDisclosure(p.name, amount, iv)} />;
                })}
              </div>
            </div>
          )}
        </section>
      ) : (
        <section data-testid="choose-plan">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-primary">Subscribe</h2>
            {annualOffered && (
            <div className="inline-flex rounded-lg border p-1 text-sm" role="group" aria-label="Billing interval">
              <Link href={`/app/billing?interval=month${preferred ? `&plan=${preferred}` : ""}`} aria-current={interval === "month" ? "true" : undefined} className={`rounded-md px-3 py-1 ${interval === "month" ? "bg-primary text-primary-foreground" : ""}`}>Monthly</Link>
              <Link href={`/app/billing?interval=year${preferred ? `&plan=${preferred}` : ""}`} aria-current={interval === "year" ? "true" : undefined} className={`rounded-md px-3 py-1 ${interval === "year" ? "bg-primary text-primary-foreground" : ""}`}>Yearly</Link>
            </div>
            )}
          </div>
          {!paymentsReady && <p className="mt-3 rounded-lg border bg-muted/50 p-3 text-sm">Online payments are being set up. You can explore your dashboard in the meantime.</p>}
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {data.plans.map((p) => {
              const amount = interval === "year" ? p.annualPriceCents : p.monthlyPriceCents;
              const configured = Boolean(resolvePriceId(p, interval)) && amount !== null;
              return (
                <CheckoutPlanCard
                  key={p.id} planKey={p.key} name={p.name} tagline={p.tagline} features={p.featureBullets} interval={interval}
                  priceLabel={amount === null ? "Not available yearly" : `${formatCents(amount)} / ${interval}`}
                  highlight={preferred ? preferred === p.key : p.highlight}
                  disabledReason={!p.isPurchasable ? "Not yet available for purchase." : !paymentsReady ? "Online payments are being set up." : !configured ? "Not available for online checkout yet." : !canManage ? "Ask your company owner to choose a plan." : null}
                  disclosure={amount === null ? "" : recurringDisclosure(p.name, amount, interval)}
                />
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Prices in USD. You&apos;ll enter your card on Stripe&apos;s secure checkout page; TruckPilot Pro never sees or stores your card number. Your plan activates once the payment is confirmed.</p>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-primary">Payment history</h2>
        {data.transactions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead>Invoice</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.transactions.map((t) => {
                  const inv = data.invoices.find((i) => i.id === t.invoiceId);
                  return (
                    <TableRow key={t.id}>
                      <TableCell>{formatDate(t.occurredAt, { dateStyle: "medium" })}</TableCell>
                      <TableCell>{t.kind === "subscription" ? "Subscription" : t.kind === "service_order" ? "Service" : t.kind}{t.livemode ? "" : " (test)"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCents(t.amountCents)}{t.refundedCents > 0 && <span className="block text-xs text-muted-foreground">−{formatCents(t.refundedCents)} refunded</span>}</TableCell>
                      <TableCell><Badge variant={PAY[t.status]?.variant ?? "outline"}>{PAY[t.status]?.label ?? t.status}</Badge></TableCell>
                      <TableCell>{inv?.hostedInvoiceUrl ? <a href={inv.hostedInvoiceUrl} target="_blank" rel="noopener noreferrer" className="text-accent underline">{inv.number ?? "View"}</a> : "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
      <p className="mt-6 text-xs text-muted-foreground">Subscription fees are private fees for TruckPilot Pro software. They don&apos;t include any government fees. Questions about a charge? <Link href="/contact" className="underline">Contact support</Link>. See our <Link href="/refund-policy" className="underline">refund policy</Link>.</p>
    </div>
  );
}
