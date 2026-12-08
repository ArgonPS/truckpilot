import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { __setPaymentProviderForTests } from "@/server/providers/payments";
import {
  BillingError, cancelSubscription, changePlan, EntitlementError, getBillingOverview, getEntitlements, refundPayment, startSubscriptionCheckout,
} from "@/server/modules/billing";
import { processStripeEvent, reconcileSubscriptions } from "@/server/modules/stripe-webhooks";
import { checkPublicRecord } from "@/server/modules/carrier-profile";
import { POST as webhookPOST } from "@/app/api/webhooks/stripe/route";
import { getDevOutbox } from "@/server/providers/email";
import { addMember, makeOrgWithOwner, makeStaff } from "./helpers";
import { FakePaymentProvider, checkoutSession, evt, invoice, signedPayload, subscriptionObj } from "./stripe-helpers";
import type Stripe from "stripe";

const ENV = { ...process.env };
let fake: FakePaymentProvider;
const uid = () => `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

beforeAll(() => {
  process.env.STRIPE_STARTER_PRICE_ID = "price_starter_month";
  process.env.STRIPE_STARTER_ANNUAL_PRICE_ID = "price_starter_year";
  process.env.STRIPE_PROFESSIONAL_PRICE_ID = "price_pro_month";
  process.env.STRIPE_MANAGED_PRICE_ID = "price_managed_month";
  fake = new FakePaymentProvider();
  __setPaymentProviderForTests(fake);
});
afterAll(() => {
  __setPaymentProviderForTests(null);
  process.env = { ...ENV };
});

/** Creates an org, starts checkout and returns ids for webhook simulation. */
async function checkoutFor(planKey = "starter") {
  const t = await makeOrgWithOwner(`Billing Co ${uid()}`);
  const res = await startSubscriptionCheckout(t.ctx, { planKey, interval: "month", email: t.owner.email });
  const local = await db.subscription.findUniqueOrThrow({ where: { id: res.subscriptionId } });
  return { ...t, local, stripeSub: `sub_test_${uid()}`, customer: `cus_test_${uid()}` };
}

async function pay(t: Awaited<ReturnType<typeof checkoutFor>>, invId = `in_test_${uid()}`) {
  await processStripeEvent(evt("checkout.session.completed", checkoutSession({ id: t.local.stripeCheckoutSessionId!, orgId: t.org.id, subId: t.local.id, stripeSub: t.stripeSub, customer: t.customer })), fake);
  await processStripeEvent(evt("invoice.paid", invoice({ id: invId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id })), fake);
  return invId;
}

describe("checkout", () => {
  it("creates an incomplete subscription, a payment authorization and a funnel event, without granting access", async () => {
    const t = await checkoutFor();
    expect(t.local.status).toBe("INCOMPLETE");
    expect(t.local.stripePriceId).toBe("price_starter_month");
    expect(await db.paymentAuthorization.count({ where: { organizationId: t.org.id } })).toBe(1);
    expect(await db.funnelEvent.count({ where: { organizationId: t.org.id, name: "checkout_initiated" } })).toBe(1);
    const call = fake.calls.findLast((c) => c.method === "createSubscriptionCheckout")!.args[0] as { metadata: Record<string, string>; idempotencyKey: string };
    expect(call.metadata).toMatchObject({ organizationId: t.org.id, subscriptionId: t.local.id });
    expect(call.idempotencyKey).toBe(`checkout:${t.local.id}`);
    expect((await getEntitlements(t.org.id)).features.size).toBe(0);
  });

  it("refuses plans that are not purchasable, unconfigured intervals, and users without billing permission", async () => {
    const t = await makeOrgWithOwner(`Gate Co ${uid()}`);
    await expect(startSubscriptionCheckout(t.ctx, { planKey: "managed", interval: "month", email: t.owner.email })).rejects.toThrow(BillingError);
    await expect(startSubscriptionCheckout(t.ctx, { planKey: "professional", interval: "year", email: t.owner.email })).rejects.toThrow(/configured/);
    const fm = await addMember(t.org.id, "org.fleet_manager");
    await expect(startSubscriptionCheckout(fm.ctx, { planKey: "starter", interval: "month", email: fm.user.email })).rejects.toThrow(/permission/i);
  });

  it("refuses checkout when payments are disabled", async () => {
    __setPaymentProviderForTests(null);
    process.env.PAYMENTS_PROVIDER = "disabled";
    const t = await makeOrgWithOwner(`Off Co ${uid()}`);
    await expect(startSubscriptionCheckout(t.ctx, { planKey: "starter", interval: "month", email: t.owner.email })).rejects.toThrow(/not configured/);
    __setPaymentProviderForTests(fake);
  });
});

describe("webhooks", () => {
  it("rejects missing and invalid signatures, accepts valid ones", async () => {
    const event = evt("ping.unhandled", { id: "obj_1", object: "thing" });
    const { payload, header } = signedPayload(event);
    const bad = await webhookPOST(new NextRequest("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": "t=1,v1=deadbeef" } }));
    expect(bad.status).toBe(400);
    const none = await webhookPOST(new NextRequest("http://localhost/api/webhooks/stripe", { method: "POST", body: payload }));
    expect(none.status).toBe(400);
    const tampered = await webhookPOST(new NextRequest("http://localhost/api/webhooks/stripe", { method: "POST", body: payload.replace("ping", "pong"), headers: { "stripe-signature": header } }));
    expect(tampered.status).toBe(400);
    const ok = await webhookPOST(new NextRequest("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": header } }));
    expect(ok.status).toBe(200);
    expect(await db.webhookEvent.findFirst({ where: { externalId: event.id } })).toMatchObject({ status: "IGNORED" });
  });

  it("activates only after verified payment, records invoice + payment, and sends a receipt", async () => {
    const t = await checkoutFor();
    await processStripeEvent(evt("checkout.session.completed", checkoutSession({ id: t.local.stripeCheckoutSessionId!, orgId: t.org.id, subId: t.local.id, stripeSub: t.stripeSub, customer: t.customer, paid: false })), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).status).toBe("INCOMPLETE");
    expect((await getEntitlements(t.org.id)).features.size).toBe(0);
    const invId = `in_test_${uid()}`;
    await processStripeEvent(evt("invoice.paid", invoice({ id: invId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id })), fake);
    const sub = await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.stripeSubscriptionId).toBe(t.stripeSub);
    expect((await getEntitlements(t.org.id)).features.has("feature.dot_monitoring")).toBe(true);
    const txn = await db.paymentTransaction.findUniqueOrThrow({ where: { stripeInvoiceId: invId } });
    expect(txn).toMatchObject({ status: "SUCCEEDED", amountCents: 2900, stripePaymentIntentId: `pi_for_${invId}`, livemode: false });
    expect(await db.invoice.count({ where: { stripeInvoiceId: invId, status: "PAID" } })).toBe(1);
    expect(await db.funnelEvent.count({ where: { organizationId: t.org.id, name: "first_payment" } })).toBe(1);
    expect(getDevOutbox().some((m) => m.to === t.owner.email && /Receipt/.test(m.subject))).toBe(true);
    expect(getDevOutbox().some((m) => m.to === t.owner.email && /subscription is active/.test(m.subject))).toBe(true);
  });

  it("is idempotent: a duplicate delivery changes nothing", async () => {
    const t = await checkoutFor();
    const invId = `in_test_${uid()}`;
    const e = evt("invoice.paid", invoice({ id: invId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id }));
    expect((await processStripeEvent(e, fake)).status).toBe("processed");
    expect((await processStripeEvent(e, fake)).status).toBe("duplicate");
    // Same invoice under a different event id (Stripe can re-send) still produces one ledger row.
    await processStripeEvent(evt("invoice.paid", invoice({ id: invId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id })), fake);
    expect(await db.paymentTransaction.count({ where: { stripeInvoiceId: invId } })).toBe(1);
    expect(await db.funnelEvent.count({ where: { dedupeKey: `purchase:${invId}` } })).toBe(1);
  });

  it("handles invoice.paid arriving before checkout.session.completed", async () => {
    const t = await checkoutFor();
    await processStripeEvent(evt("invoice.paid", invoice({ id: `in_test_${uid()}`, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id })), fake);
    const sub = await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } });
    expect(sub).toMatchObject({ status: "ACTIVE", stripeSubscriptionId: t.stripeSub });
  });

  it("does not let metadata from one organization activate another organization's subscription", async () => {
    const a = await checkoutFor();
    const b = await makeOrgWithOwner(`Intruder ${uid()}`);
    await processStripeEvent(evt("checkout.session.completed", checkoutSession({ id: a.local.stripeCheckoutSessionId!, orgId: b.org.id, subId: a.local.id, stripeSub: a.stripeSub, customer: a.customer })), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: a.local.id } })).status).toBe("INCOMPLETE");
    expect((await getEntitlements(b.org.id)).features.size).toBe(0);
    const overview = await getBillingOverview(b.ctx);
    expect(overview.subscription).toBeNull();
    expect(overview.transactions).toHaveLength(0);
  });

  it("moves to past due on a failed renewal and back to active when paid", async () => {
    const t = await checkoutFor();
    await pay(t);
    const failedId = `in_test_${uid()}`;
    await processStripeEvent(evt("invoice.payment_failed", invoice({ id: failedId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id, reason: "subscription_cycle", paid: false })), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).status).toBe("PAST_DUE");
    expect(await db.paymentTransaction.findUnique({ where: { stripeInvoiceId: failedId } })).toMatchObject({ status: "FAILED" });
    expect((await getEntitlements(t.org.id)).status).toBe("PAST_DUE"); // grace while Stripe retries
    expect(getDevOutbox().some((m) => m.to === t.owner.email && /didn't go through/.test(m.subject))).toBe(true);
    await processStripeEvent(evt("invoice.paid", invoice({ id: failedId, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id, reason: "subscription_cycle" })), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).status).toBe("ACTIVE");
    expect(await db.paymentTransaction.findUnique({ where: { stripeInvoiceId: failedId } })).toMatchObject({ status: "SUCCEEDED" });
    expect(await db.funnelEvent.count({ where: { organizationId: t.org.id, name: "renewal" } })).toBe(1);
  });

  it("applies upgrades and downgrades from verified subscription updates", async () => {
    const t = await checkoutFor();
    await pay(t);
    await changePlan(t.ctx, { planKey: "professional", interval: "month" });
    expect(fake.calls.findLast((c) => c.method === "changeSubscriptionPrice")?.args.slice(0, 2)).toEqual([t.stripeSub, "price_pro_month"]);
    // Nothing changes locally until Stripe confirms.
    expect((await getEntitlements(t.org.id)).planKey).toBe("starter");
    await processStripeEvent(evt("customer.subscription.updated", subscriptionObj({ id: t.stripeSub, orgId: t.org.id, subId: t.local.id, priceId: "price_pro_month", amount: 7900 })), fake);
    let e = await getEntitlements(t.org.id);
    expect(e.planKey).toBe("professional");
    expect(e.features.has("feature.audit_center")).toBe(true);
    await processStripeEvent(evt("customer.subscription.updated", subscriptionObj({ id: t.stripeSub, orgId: t.org.id, subId: t.local.id, priceId: "price_starter_month", amount: 2900 })), fake);
    e = await getEntitlements(t.org.id);
    expect(e.planKey).toBe("starter");
    expect(e.features.has("feature.audit_center")).toBe(false);
    await expect(changePlan(t.ctx, { planKey: "managed", interval: "month" })).rejects.toThrow(/isn't available/);
  });

  it("cancels at period end and removes access when the subscription ends", async () => {
    const t = await checkoutFor();
    await pay(t);
    await cancelSubscription(t.ctx, "Too expensive");
    expect(fake.calls.findLast((c) => c.method === "setCancelAtPeriodEnd")?.args.slice(0, 2)).toEqual([t.stripeSub, true]);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).cancelAtPeriodEnd).toBe(true);
    expect((await getEntitlements(t.org.id)).planKey).toBe("starter"); // still active until period end
    await processStripeEvent(evt("customer.subscription.deleted", { ...subscriptionObj({ id: t.stripeSub, orgId: t.org.id, subId: t.local.id, priceId: "price_starter_month", amount: 2900, status: "canceled" }), ended_at: Math.floor(Date.now() / 1000) }), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).status).toBe("CANCELED");
    expect((await getEntitlements(t.org.id)).features.size).toBe(0);
    expect(await db.funnelEvent.count({ where: { organizationId: t.org.id, name: "cancellation" } })).toBe(1);
    expect(await db.auditLog.count({ where: { organizationId: t.org.id, action: "billing.subscription.cancel" } })).toBe(1);
  });

  it("refunds through the provider with audit, and records the confirmed refund", async () => {
    const t = await checkoutFor();
    const invId = await pay(t);
    const txn = await db.paymentTransaction.findUniqueOrThrow({ where: { stripeInvoiceId: invId } });
    const support = await makeStaff("SUPPORT_AGENT");
    await expect(refundPayment(support, { paymentTransactionId: txn.id, amountCents: 100, reason: "test" })).rejects.toThrow();
    const admin = await makeStaff("SUPER_ADMIN");
    await expect(refundPayment(admin, { paymentTransactionId: txn.id, amountCents: 999_999, reason: "too much" })).rejects.toThrow(/larger/);
    const refund = await refundPayment(admin, { paymentTransactionId: txn.id, amountCents: 1000, reason: "Goodwill" });
    const call = fake.calls.findLast((c) => c.method === "createRefund")!.args[0] as { paymentIntentId: string; amountCents: number; idempotencyKey: string };
    expect(call).toMatchObject({ paymentIntentId: txn.stripePaymentIntentId, amountCents: 1000, idempotencyKey: `refund:${refund.id}` });
    expect(await db.auditLog.count({ where: { action: "admin.billing.refund", targetId: txn.id } })).toBe(1);
    await processStripeEvent(evt("refund.updated", { id: refund.stripeRefundId, object: "refund", amount: 1000, currency: "usd", status: "succeeded", payment_intent: txn.stripePaymentIntentId, metadata: { refundId: refund.id }, reason: null }), fake);
    await processStripeEvent(evt("charge.refunded", { id: "ch_test", object: "charge", amount_refunded: 1000, payment_intent: txn.stripePaymentIntentId }), fake);
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe("SUCCEEDED");
    expect(await db.paymentTransaction.findUniqueOrThrow({ where: { id: txn.id } })).toMatchObject({ status: "PARTIALLY_REFUNDED", refundedCents: 1000 });
    expect(await db.funnelEvent.count({ where: { name: "refund", organizationId: t.org.id } })).toBe(1);
  });

  it("ignores live-mode events while live payments are disabled", async () => {
    const t = await checkoutFor();
    const r = await processStripeEvent(evt("invoice.paid", invoice({ id: `in_live_${uid()}`, stripeSub: t.stripeSub, orgId: t.org.id, subId: t.local.id }), true), fake);
    expect(r.status).toBe("ignored");
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).status).toBe("INCOMPLETE");
  });

  it("closes abandoned checkouts and re-syncs from Stripe during reconciliation", async () => {
    const t = await checkoutFor();
    await pay(t);
    fake.retrieveSubscriptionImpl = (id) => subscriptionObj({ id, orgId: t.org.id, subId: t.local.id, priceId: "price_starter_month", amount: 2900, cancelAtPeriodEnd: true }) as unknown as Stripe.Subscription;
    const abandoned = await checkoutFor();
    await db.subscription.update({ where: { id: abandoned.local.id }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    const res = await reconcileSubscriptions(fake);
    expect(res.closedAbandoned).toBeGreaterThanOrEqual(1);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: t.local.id } })).cancelAtPeriodEnd).toBe(true);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: abandoned.local.id } })).status).toBe("CANCELED");
  });
});

describe("entitlement enforcement", () => {
  it("public record monitoring requires a paid plan", async () => {
    const t = await makeOrgWithOwner(`Unpaid ${uid()}`);
    await expect(checkPublicRecord(t.ctx)).rejects.toBeInstanceOf(EntitlementError);
    const paid = await checkoutFor();
    await pay(paid);
    await db.organization.update({ where: { id: paid.org.id }, data: { usdotNumber: null } });
    await expect(checkPublicRecord(paid.ctx)).resolves.toMatchObject({ status: "no_usdot" });
  });
});
