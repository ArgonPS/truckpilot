import "server-only";
import Stripe from "stripe";
import type { OneTimeCheckoutInput, PaymentProvider, SubscriptionCheckoutInput } from "./types";

/**
 * Stripe adapter: hosted Checkout, Billing, Customer Portal, Refunds, signed webhooks.
 * Currency is USD (a Canadian Stripe account can price in USD for US customers).
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const;
  readonly livemode: boolean;
  private readonly stripe: Stripe;

  constructor(secretKey: string, private readonly webhookSecret: string | undefined, client?: Stripe) {
    this.livemode = /^(sk|rk)_live_/.test(secretKey);
    this.stripe = client ?? new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: "TruckPilot Pro" } });
  }

  async createSubscriptionCheckout(i: SubscriptionCheckoutInput) {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "subscription",
        // The live account defaults this on. Leaving it on makes Stripe the seller and adds their fee.
        managed_payments: { enabled: false },
        line_items: [{ price: i.priceId, quantity: 1 }],
        ...(i.customerId ? { customer: i.customerId } : { customer_email: i.customerEmail }),
        client_reference_id: i.clientReferenceId,
        metadata: i.metadata,
        subscription_data: { metadata: i.metadata },
        // Payment methods are managed in the Stripe Dashboard (cards first; ACH later). Optionally pin a configuration.
        ...(process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION ? { payment_method_configuration: process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION } : {}),
        billing_address_collection: "auto",
        allow_promotion_codes: false,
        success_url: i.successUrl,
        cancel_url: i.cancelUrl,
      },
      { idempotencyKey: i.idempotencyKey },
    );
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { id: session.id, url: session.url };
  }

  async createOneTimeCheckout(i: OneTimeCheckoutInput) {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "payment",
        managed_payments: { enabled: false },
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: i.amountCents, product_data: { name: i.productName } } }],
        ...(i.customerId ? { customer: i.customerId } : { customer_email: i.customerEmail, customer_creation: "always" }),
        client_reference_id: i.clientReferenceId,
        metadata: i.metadata,
        payment_intent_data: { metadata: i.metadata },
        ...(process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION ? { payment_method_configuration: process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION } : {}),
        success_url: i.successUrl,
        cancel_url: i.cancelUrl,
      },
      { idempotencyKey: i.idempotencyKey },
    );
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { id: session.id, url: session.url };
  }

  async createPortalSession(customerId: string, returnUrl: string) {
    const s = await this.stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl });
    return { url: s.url };
  }

  async setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean, idempotencyKey: string) {
    await this.stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: cancel }, { idempotencyKey });
  }

  async changeSubscriptionPrice(subscriptionId: string, newPriceId: string, idempotencyKey: string, currentPriceId: string) {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const item = sub.items.data.find((it) => it.price?.id === currentPriceId);
    if (!item) throw new Error("The current plan price is not on this subscription.");
    await this.stripe.subscriptions.update(
      subscriptionId,
      { items: [{ id: item.id, price: newPriceId }], proration_behavior: "create_prorations", cancel_at_period_end: false },
      { idempotencyKey },
    );
  }

  async setAddOnQuantities(subscriptionId: string, items: { priceId: string; itemId: string | null; quantity: number }[], idempotencyKey: string) {
    const sub = await this.stripe.subscriptions.update(
      subscriptionId,
      { items: items.map((i) => (i.itemId ? { id: i.itemId, quantity: i.quantity } : { price: i.priceId, quantity: i.quantity })), proration_behavior: "create_prorations" },
      { idempotencyKey },
    );
    const out: Record<string, string> = {};
    for (const it of sub.items.data) out[it.price.id] = it.id;
    return out;
  }

  async createRefund(i: { paymentIntentId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }) {
    const r = await this.stripe.refunds.create({ payment_intent: i.paymentIntentId, amount: i.amountCents, metadata: i.metadata }, { idempotencyKey: i.idempotencyKey });
    return { id: r.id, status: r.status ?? "pending" };
  }

  retrieveSubscription(subscriptionId: string) {
    return this.stripe.subscriptions.retrieve(subscriptionId);
  }

  async getInvoicePaymentIntentId(invoiceId: string) {
    const payments = await this.stripe.invoicePayments.list({ invoice: invoiceId, limit: 5 });
    const paid = payments.data.find((p) => p.status === "paid") ?? payments.data[0];
    const pi = paid?.payment.payment_intent;
    return typeof pi === "string" ? pi : pi?.id ?? null;
  }

  constructWebhookEvent(rawBody: string, signature: string) {
    if (!this.webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
    return this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret, 300);
  }
}
