import "server-only";
import type Stripe from "stripe";
import { db } from "@/server/db/client";
import { logger } from "@/lib/logger";
import { PaymentsDisabledError, type PaymentProvider } from "./types";
import { StripePaymentProvider } from "./stripe";

export { PaymentsDisabledError } from "./types";
export type { PaymentProvider } from "./types";

class DisabledPaymentProvider implements PaymentProvider {
  readonly name = "disabled" as const;
  readonly livemode = false;
  constructor(private readonly reason = "Online payments are not configured yet.") {}
  private fail(): never {
    throw new PaymentsDisabledError(this.reason);
  }
  createSubscriptionCheckout = async () => this.fail();
  createOneTimeCheckout = async () => this.fail();
  createPortalSession = async () => this.fail();
  setCancelAtPeriodEnd = async () => this.fail();
  changeSubscriptionPrice = async () => this.fail();
  setAddOnQuantities = async () => this.fail();
  createRefund = async () => this.fail();
  retrieveSubscription = async () => this.fail();
  getInvoicePaymentIntentId = async () => null;
  constructWebhookEvent(): Stripe.Event {
    return this.fail();
  }
}

let override: PaymentProvider | null = null;
/** Test hook: inject a fake provider. */
export function __setPaymentProviderForTests(p: PaymentProvider | null) {
  override = p;
}

/**
 * Live payments need BOTH STRIPE_LIVE_PAYMENTS_ENABLED=true and the admin setting
 * payments.live_mode_enabled=true. Until the owner explicitly authorizes live mode, a live key is refused.
 */
export async function isLivePaymentsAllowed(): Promise<boolean> {
  if (process.env.STRIPE_LIVE_PAYMENTS_ENABLED !== "true") return false;
  const s = await db.systemSetting.findUnique({ where: { key: "payments.live_mode_enabled" } });
  return s?.value === true;
}

export async function getPaymentProvider(): Promise<PaymentProvider> {
  if (override) return override;
  if ((process.env.PAYMENTS_PROVIDER ?? "disabled") !== "stripe") return new DisabledPaymentProvider();
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return new DisabledPaymentProvider();
  const isLive = /^(sk|rk)_live_/.test(key);
  if (isLive && !(await isLivePaymentsAllowed())) {
    logger.error("payments.live_key_refused", {});
    return new DisabledPaymentProvider("Live payments are not enabled.");
  }
  return new StripePaymentProvider(key, process.env.STRIPE_WEBHOOK_SECRET);
}
