import type Stripe from "stripe";

export class PaymentsDisabledError extends Error {
  constructor(message = "Online payments are not configured yet.") {
    super(message);
    this.name = "PaymentsDisabledError";
  }
}

export interface SubscriptionCheckoutInput {
  customerId: string | null;
  customerEmail: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  clientReferenceId: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}

export interface OneTimeCheckoutInput {
  customerId: string | null;
  customerEmail: string;
  amountCents: number;
  productName: string;
  successUrl: string;
  cancelUrl: string;
  clientReferenceId: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}

/**
 * Payment provider boundary. Card data is only ever collected on the provider's hosted pages;
 * this application never sees or stores card numbers or bank credentials.
 */
export interface PaymentProvider {
  readonly name: "stripe" | "disabled";
  /** True when the provider is using live (real money) credentials. */
  readonly livemode: boolean;
  createSubscriptionCheckout(input: SubscriptionCheckoutInput): Promise<{ id: string; url: string }>;
  createOneTimeCheckout(input: OneTimeCheckoutInput): Promise<{ id: string; url: string }>;
  createPortalSession(customerId: string, returnUrl: string): Promise<{ url: string }>;
  setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean, idempotencyKey: string): Promise<void>;
  /** Replaces the subscription item for currentPriceId. Add-on items are left as they are. */
  changeSubscriptionPrice(subscriptionId: string, newPriceId: string, idempotencyKey: string, currentPriceId: string): Promise<void>;
  /** Sets per-unit add-on quantities (extra vehicles/drivers) with proration. Returns the item id per price. */
  setAddOnQuantities(subscriptionId: string, items: { priceId: string; itemId: string | null; quantity: number }[], idempotencyKey: string): Promise<Record<string, string>>;
  createRefund(input: { paymentIntentId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<{ id: string; status: string }>;
  retrieveSubscription(subscriptionId: string): Promise<Stripe.Subscription>;
  getInvoicePaymentIntentId(invoiceId: string): Promise<string | null>;
  /** Verifies the signature and parses the event. Throws on an invalid signature. */
  constructWebhookEvent(rawBody: string, signature: string): Stripe.Event;
}
