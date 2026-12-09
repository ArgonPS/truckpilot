import Stripe from "stripe";
import type { PaymentProvider } from "@/server/providers/payments";

export const WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests_only";
const stripe = new Stripe("sk_test_dummy_key_for_offline_signature_checks");

/** Offline fake: records calls; webhook signatures are verified with the real Stripe SDK. */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const;
  readonly livemode = false;
  calls: { method: string; args: unknown[] }[] = [];
  private n = 0;
  private log(method: string, ...args: unknown[]) {
    this.calls.push({ method, args });
  }
  async createSubscriptionCheckout(i: Parameters<PaymentProvider["createSubscriptionCheckout"]>[0]) {
    this.log("createSubscriptionCheckout", i);
    const id = `cs_test_${++this.n}_${Date.now()}`;
    return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
  }
  async createOneTimeCheckout(i: Parameters<PaymentProvider["createOneTimeCheckout"]>[0]) {
    this.log("createOneTimeCheckout", i);
    return { id: `cs_test_once_${++this.n}`, url: "https://checkout.stripe.com/c/pay/once" };
  }
  async createPortalSession(customerId: string, returnUrl: string) {
    this.log("createPortalSession", customerId, returnUrl);
    return { url: "https://billing.stripe.com/p/session/test" };
  }
  async setCancelAtPeriodEnd(id: string, cancel: boolean, key: string) {
    this.log("setCancelAtPeriodEnd", id, cancel, key);
  }
  async setAddOnQuantities(id: string, items: { priceId: string; itemId: string | null; quantity: number }[], key: string) {
    this.log("setAddOnQuantities", id, items, key);
    return Object.fromEntries(items.map((i) => [i.priceId, i.itemId ?? `si_${i.priceId}`]));
  }
  async changeSubscriptionPrice(id: string, price: string, key: string, currentPriceId: string) {
    this.log("changeSubscriptionPrice", id, price, key, currentPriceId);
  }
  async createRefund(i: Parameters<PaymentProvider["createRefund"]>[0]) {
    this.log("createRefund", i);
    return { id: `re_test_${++this.n}_${Date.now()}`, status: "pending" };
  }
  retrieveSubscriptionImpl: (id: string) => Stripe.Subscription = () => { throw new Error("not stubbed"); };
  async retrieveSubscription(id: string) {
    this.log("retrieveSubscription", id);
    return this.retrieveSubscriptionImpl(id);
  }
  paymentIntentFor = new Map<string, string>();
  async getInvoicePaymentIntentId(invoiceId: string) {
    return this.paymentIntentFor.get(invoiceId) ?? `pi_for_${invoiceId}`;
  }
  constructWebhookEvent(rawBody: string, signature: string) {
    return stripe.webhooks.constructEvent(rawBody, signature, WEBHOOK_SECRET);
  }
}

export function signedPayload(event: object) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { payload, header };
}

let seq = 0;
export function evt<T extends object>(type: string, object: T, livemode = false) {
  return { id: `evt_test_${Date.now()}_${++seq}`, object: "event", api_version: "2026-11-18.endive", created: Math.floor(Date.now() / 1000), livemode, type, data: { object }, pending_webhooks: 1, request: { id: null, idempotency_key: null } } as unknown as Stripe.Event;
}

export function checkoutSession(o: { id: string; orgId: string; subId: string; stripeSub: string; customer: string; paid?: boolean }) {
  return { id: o.id, object: "checkout.session", mode: "subscription", payment_status: o.paid === false ? "unpaid" : "paid", status: "complete", customer: o.customer, subscription: o.stripeSub, metadata: { organizationId: o.orgId, subscriptionId: o.subId, planKey: "starter", interval: "month" }, amount_total: 2900, payment_intent: null };
}

export function invoice(o: { id: string; stripeSub: string; orgId: string; subId: string; amount?: number; reason?: string; attempt?: number; paid?: boolean }) {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: o.id, object: "invoice", number: `INV-${o.id.slice(-6)}`, currency: "usd", subtotal: o.amount ?? 2900, total: o.amount ?? 2900,
    amount_paid: o.paid === false ? 0 : o.amount ?? 2900, amount_due: o.amount ?? 2900, attempt_count: o.attempt ?? 1, billing_reason: o.reason ?? "subscription_create",
    hosted_invoice_url: "https://invoice.stripe.com/i/test", created: now, period_start: now, period_end: now,
    status_transitions: { paid_at: now },
    lines: { object: "list", data: [{ period: { start: now, end: now + 30 * 86400 } }] },
    parent: { type: "subscription_details", subscription_details: { subscription: o.stripeSub, metadata: { organizationId: o.orgId, subscriptionId: o.subId } } },
  };
}

export function subscriptionObj(o: { id: string; orgId: string; subId: string; status?: string; priceId: string; amount: number; cancelAtPeriodEnd?: boolean; interval?: "month" | "year" }) {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: o.id, object: "subscription", status: o.status ?? "active", livemode: false, cancel_at_period_end: o.cancelAtPeriodEnd ?? false, cancel_at: null, canceled_at: null, ended_at: null,
    metadata: { organizationId: o.orgId, subscriptionId: o.subId },
    items: { object: "list", data: [{ id: "si_test", current_period_start: now, current_period_end: now + 30 * 86400, price: { id: o.priceId, unit_amount: o.amount, recurring: { interval: o.interval ?? "month" } } }] },
    cancellation_details: { reason: null },
  };
}
