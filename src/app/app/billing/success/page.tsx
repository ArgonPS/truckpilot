import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { Button } from "@/components/ui/button";
import { ConversionReporter } from "@/components/analytics/conversion-reporter";

export const metadata: Metadata = { title: "Payment confirmation" };
export const dynamic = "force-dynamic";

/**
 * Landing page after Stripe Checkout. It never activates anything itself: it only shows the state that
 * the verified webhook recorded, and hands a verified, de-duplicated purchase conversion to the browser.
 */
export default async function BillingSuccessPage({ searchParams }: PageProps<"/app/billing/success">) {
  const ctx = await requireOrgContext("billing:read");
  const sp = await searchParams;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id.slice(0, 200) : null;
  const sub = sessionId ? await db.subscription.findFirst({ where: { organizationId: ctx.organizationId, stripeCheckoutSessionId: sessionId }, include: { plan: true } }) : null;
  const active = sub && ["ACTIVE", "TRIALING", "PAST_DUE"].includes(sub.status);
  // Conversion to report: the verified first payment for this org that hasn't been handed to the browser yet.
  const conversion = active
    ? await db.funnelEvent.findFirst({ where: { organizationId: ctx.organizationId, name: "first_payment", clientReportedAt: null }, orderBy: { occurredAt: "desc" } })
    : null;
  if (conversion) await db.funnelEvent.update({ where: { id: conversion.id }, data: { clientReportedAt: new Date() } });

  return (
    <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center">
      {active ? (
        <>
          <CheckCircle2Icon className="mx-auto size-12 text-success" aria-hidden />
          <h1 className="mt-4 text-2xl font-bold text-primary">You&apos;re all set</h1>
          <p className="mt-2 text-muted-foreground">Your {sub.plan.name} plan is active. A receipt is on its way to your email.</p>
          <Button className="mt-6" variant="accent" asChild><Link href="/app">Go to my dashboard</Link></Button>
          {conversion && (
            <ConversionReporter transactionId={conversion.dedupeKey ?? conversion.id} valueCents={conversion.valueCents ?? 0} currency={conversion.currency ?? "usd"} plan={sub.plan.key} livemode={conversion.livemode} />
          )}
        </>
      ) : (
        <>
          <Loader2Icon className="mx-auto size-10 animate-spin text-accent" aria-hidden />
          <h1 className="mt-4 text-2xl font-bold text-primary">Confirming your payment…</h1>
          <p className="mt-2 text-muted-foreground" role="status">We&apos;re waiting for Stripe to confirm your payment. This usually takes a few seconds. Your plan activates only after the payment is confirmed.</p>
          <meta httpEquiv="refresh" content="4" />
          <Button className="mt-6" variant="outline" asChild><Link href="/app/billing">Back to billing</Link></Button>
        </>
      )}
    </div>
  );
}
