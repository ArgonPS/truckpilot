import "server-only";
import { listVisiblePlans } from "@/server/modules/catalog";
import type { BillingInterval, SubscriptionStatus } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, assertStaffPermission, type StaffContext, type TenantContext } from "@/server/auth/session";
import { getPaymentProvider, PaymentsDisabledError } from "@/server/providers/payments";
import { recordFunnelEvent, type RequestAttribution, persistAttribution } from "@/server/modules/funnel";
import { getSetting } from "@/server/settings";
import { brand } from "@/config/brand";
import { formatCents } from "@/lib/format";
import { ACCESS_MESSAGES, computeAccess, type AccessState } from "@/lib/access";

export class BillingError extends Error {
  constructor(message: string, readonly code: string = "billing_error") {
    super(message);
    this.name = "BillingError";
  }
}

/** Subscription states that grant paid entitlements. PAST_DUE keeps access while Stripe retries. */
export const ENTITLED_STATUSES: SubscriptionStatus[] = ["ACTIVE", "TRIALING", "PAST_DUE"];
export const DISCLOSURE_VERSION = "2026-12-08-recurring-v1";

type Interval = "month" | "year";
const toDbInterval = (i: Interval): BillingInterval => (i === "year" ? "YEAR" : "MONTH");

/** Price ID from the plan record, falling back to env (STRIPE_STARTER_PRICE_ID, STRIPE_STARTER_ANNUAL_PRICE_ID, ...). */
export function resolvePriceId(plan: { key: string; stripeMonthlyPriceId: string | null; stripeAnnualPriceId: string | null }, interval: Interval): string | null {
  const envKey = `STRIPE_${plan.key.toUpperCase()}${interval === "year" ? "_ANNUAL" : ""}_PRICE_ID`;
  const fromPlan = interval === "year" ? plan.stripeAnnualPriceId : plan.stripeMonthlyPriceId;
  return fromPlan || process.env[envKey] || null;
}

export async function planForPriceId(priceId: string) {
  const plans = await db.subscriptionPlan.findMany();
  for (const p of plans) {
    if (resolvePriceId(p, "month") === priceId) return { plan: p, interval: "MONTH" as const };
    if (resolvePriceId(p, "year") === priceId) return { plan: p, interval: "YEAR" as const };
  }
  return null;
}

export function recurringDisclosure(planName: string, amountCents: number, interval: Interval) {
  return `By continuing, you authorize TruckPilot Pro to charge ${formatCents(amountCents)} USD to your payment method every ${interval} for the ${planName} plan until you cancel. You can cancel anytime from your billing page; cancellation takes effect at the end of the current billing period and you won't be charged again. Government fees are not included.`;
}

// ── Entitlements ──────────────────────────────────────────────────────

export interface Entitlements {
  planKey: string | null;
  planName: string | null;
  status: SubscriptionStatus | null;
  features: ReadonlySet<string>;
  includedVehicles: number;
  includedDrivers: number;
  access: AccessState;
}

/**
 * Paid features come from the newest live subscription, but only while access rules allow writing
 * (payment confirmed, inside the past-due grace period, renewal not lapsed). Otherwise the account is
 * read-only: no features, records still viewable and exportable.
 */
export async function getEntitlements(organizationId: string, now = new Date()): Promise<Entitlements> {
  const [live, latest, rules] = await Promise.all([
    db.subscription.findFirst({
      where: { organizationId, status: { in: ENTITLED_STATUSES } },
      include: { plan: { include: { entitlements: { where: { enabled: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    db.subscription.findFirst({ where: { organizationId, activatedAt: { not: null } }, orderBy: { activatedAt: "desc" } }),
    getSetting("billing.access"),
  ]);
  const access = computeAccess(live, latest, rules, now);
  if (!live || !access.canWrite) {
    return { planKey: live?.plan.key ?? null, planName: live?.plan.name ?? null, status: live?.status ?? latest?.status ?? null, features: new Set(), includedVehicles: 0, includedDrivers: 0, access };
  }
  return {
    planKey: live.plan.key, planName: live.plan.name, status: live.status,
    features: new Set(live.plan.entitlements.map((e) => e.key)),
    includedVehicles: live.plan.includedVehicles + live.extraVehicles,
    includedDrivers: live.plan.includedDrivers + live.extraDrivers,
    access,
  };
}

export class EntitlementError extends Error {
  constructor(readonly feature: string, message = "Your current plan doesn't include this feature.") {
    super(message);
    this.name = "EntitlementError";
  }
}

export async function assertEntitlement(organizationId: string, feature: string) {
  const e = await getEntitlements(organizationId);
  if (!e.access.canWrite) throw new EntitlementError(feature, ACCESS_MESSAGES[e.access.reason]);
  if (!e.features.has(feature)) throw new EntitlementError(feature);
  return e;
}

// ── Customer billing actions ──────────────────────────────────────────

export async function getBillingOverview(ctx: TenantContext) {
  assertPermission(ctx, "billing:read");
  const [org, subscription, invoices, transactions, plans] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { stripeCustomerId: true, name: true } }),
    db.subscription.findFirst({ where: { organizationId: ctx.organizationId, status: { in: ENTITLED_STATUSES } }, include: { plan: true }, orderBy: { createdAt: "desc" } }),
    db.invoice.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { issuedAt: "desc" }, take: 24 }),
    db.paymentTransaction.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { occurredAt: "desc" }, take: 24, include: { refunds: true } }),
    listVisiblePlans(),
  ]);
  return { org, subscription, invoices, transactions, plans };
}

export async function startSubscriptionCheckout(
  ctx: TenantContext,
  input: { planKey: string; interval: Interval; email: string; attribution?: RequestAttribution; meta?: { ipAddress?: string | null; userAgent?: string | null } },
) {
  assertPermission(ctx, "billing:manage");
  const flags = await getSetting("features.flags");
  if (!flags.checkout) throw new BillingError("Checkout is temporarily unavailable. Please try again later.", "checkout_disabled");
  const plan = await db.subscriptionPlan.findUnique({ where: { key: input.planKey } });
  if (!plan || !plan.isVisible || !plan.isPurchasable) throw new BillingError("This plan isn't available for purchase.", "plan_unavailable");
  const amountCents = input.interval === "year" ? plan.annualPriceCents : plan.monthlyPriceCents;
  if (amountCents === null) throw new BillingError("Annual billing isn't available for this plan.", "interval_unavailable");
  const priceId = resolvePriceId(plan, input.interval);
  if (!priceId) throw new BillingError("Online checkout for this plan isn't configured yet.", "price_not_configured");
  const live = await db.subscription.findFirst({ where: { organizationId: ctx.organizationId, status: { in: ENTITLED_STATUSES } } });
  if (live) throw new BillingError("You already have an active subscription. Use \"Change plan\" instead.", "already_subscribed");
  const provider = await getPaymentProvider();
  if (provider.name === "disabled") throw new PaymentsDisabledError();

  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  const disclosure = recurringDisclosure(plan.name, amountCents, input.interval);
  const local = await db.$transaction(async (tx) => {
    await tx.paymentAuthorization.create({
      data: {
        organizationId: ctx.organizationId, userId: ctx.userId, kind: "recurring_subscription", disclosureText: disclosure,
        disclosureVersion: DISCLOSURE_VERSION, amountCents, interval: toDbInterval(input.interval),
        ipAddress: input.meta?.ipAddress ?? null, userAgent: input.meta?.userAgent ?? null,
      },
    });
    await tx.consentRecord.create({
      data: { userId: ctx.userId, organizationId: ctx.organizationId, type: "RECURRING_PAYMENT_AUTHORIZATION", granted: true, documentVersion: DISCLOSURE_VERSION, ipAddress: input.meta?.ipAddress ?? null, userAgent: input.meta?.userAgent ?? null },
    });
    const sub = await tx.subscription.create({
      data: { organizationId: ctx.organizationId, planId: plan.id, status: "INCOMPLETE", interval: toDbInterval(input.interval), unitPriceCents: amountCents, stripePriceId: priceId, livemode: provider.livemode },
    });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "billing.checkout.start", targetType: "subscription", targetId: sub.id, metadata: { plan: plan.key, interval: input.interval, amountCents }, ...input.meta }, tx);
    return sub;
  });

  const session = await provider.createSubscriptionCheckout({
    customerId: org.stripeCustomerId,
    customerEmail: input.email,
    priceId,
    successUrl: `${brand.url}/app/billing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${brand.url}/app/billing?canceled=1`,
    clientReferenceId: ctx.organizationId,
    metadata: { organizationId: ctx.organizationId, subscriptionId: local.id, planKey: plan.key, interval: input.interval },
    idempotencyKey: `checkout:${local.id}`,
  });
  await db.subscription.update({ where: { id: local.id }, data: { stripeCheckoutSessionId: session.id } });
  await recordFunnelEvent({
    name: "checkout_initiated", dedupeKey: `checkout_initiated:${local.id}`, organizationId: ctx.organizationId, userId: ctx.userId,
    visitorKey: input.attribution?.visitorKey, valueCents: amountCents, currency: "usd", livemode: provider.livemode,
    properties: { plan: plan.key, interval: input.interval },
  });
  if (input.attribution) {
    const already = await db.marketingAttribution.count({ where: { organizationId: ctx.organizationId } });
    if (!already) await persistAttribution({ organizationId: ctx.organizationId, userId: ctx.userId }, input.attribution);
  }
  return { url: session.url, subscriptionId: local.id };
}

export async function openCustomerPortal(ctx: TenantContext) {
  assertPermission(ctx, "billing:manage");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  if (!org.stripeCustomerId) throw new BillingError("There's no billing account yet. Choose a plan first.", "no_customer");
  const provider = await getPaymentProvider();
  return provider.createPortalSession(org.stripeCustomerId, `${brand.url}/app/billing`);
}

async function liveSubscription(ctx: TenantContext) {
  const sub = await db.subscription.findFirst({ where: { organizationId: ctx.organizationId, status: { in: ENTITLED_STATUSES } }, include: { plan: true } });
  if (!sub || !sub.stripeSubscriptionId) throw new BillingError("No active subscription.", "no_subscription");
  return sub as typeof sub & { stripeSubscriptionId: string };
}

/** Cancels at the end of the paid period. The webhook confirms the change. */
export async function cancelSubscription(ctx: TenantContext, reason: string | null, meta: { ipAddress?: string | null; userAgent?: string | null } = {}) {
  assertPermission(ctx, "billing:manage");
  const sub = await liveSubscription(ctx);
  const provider = await getPaymentProvider();
  await provider.setCancelAtPeriodEnd(sub.stripeSubscriptionId, true, `cancel:${sub.id}:${sub.updatedAt.getTime()}`);
  await db.$transaction(async (tx) => {
    await tx.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: true, cancellationReason: reason?.slice(0, 500) ?? null } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "billing.subscription.cancel", targetType: "subscription", targetId: sub.id, metadata: { reason }, ...meta }, tx);
  });
}

export async function resumeSubscription(ctx: TenantContext, meta: { ipAddress?: string | null; userAgent?: string | null } = {}) {
  assertPermission(ctx, "billing:manage");
  const sub = await liveSubscription(ctx);
  const provider = await getPaymentProvider();
  await provider.setCancelAtPeriodEnd(sub.stripeSubscriptionId, false, `resume:${sub.id}:${sub.updatedAt.getTime()}`);
  await db.$transaction(async (tx) => {
    await tx.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: false, cancellationReason: null } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "billing.subscription.resume", targetType: "subscription", targetId: sub.id, ...meta }, tx);
  });
}

/** Upgrade or downgrade immediately with proration. Local plan/price is updated by the verified webhook. */
export async function changePlan(ctx: TenantContext, input: { planKey: string; interval: Interval }, meta: { ipAddress?: string | null; userAgent?: string | null } = {}) {
  assertPermission(ctx, "billing:manage");
  const sub = await liveSubscription(ctx);
  const plan = await db.subscriptionPlan.findUnique({ where: { key: input.planKey } });
  if (!plan || !plan.isVisible || !plan.isPurchasable) throw new BillingError("This plan isn't available for purchase.", "plan_unavailable");
  const priceId = resolvePriceId(plan, input.interval);
  if (!priceId) throw new BillingError("Online checkout for this plan isn't configured yet.", "price_not_configured");
  if (!sub.stripePriceId) throw new BillingError("This subscription has no plan price to change.", "price_not_configured");
  if (priceId === sub.stripePriceId) throw new BillingError("You're already on this plan.", "same_plan");
  const amountCents = input.interval === "year" ? plan.annualPriceCents : plan.monthlyPriceCents;
  if (amountCents === null) throw new BillingError("Annual billing isn't available for this plan.", "interval_unavailable");
  const provider = await getPaymentProvider();
  await db.$transaction(async (tx) => {
    await tx.paymentAuthorization.create({
      data: { organizationId: ctx.organizationId, userId: ctx.userId, kind: "recurring_subscription", disclosureText: recurringDisclosure(plan.name, amountCents, input.interval), disclosureVersion: DISCLOSURE_VERSION, amountCents, interval: toDbInterval(input.interval), ipAddress: meta.ipAddress ?? null, userAgent: meta.userAgent ?? null },
    });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "billing.subscription.change_plan", targetType: "subscription", targetId: sub.id, metadata: { from: sub.plan.key, to: plan.key, interval: input.interval }, ...meta }, tx);
  });
  await provider.changeSubscriptionPrice(sub.stripeSubscriptionId, priceId, `change:${sub.id}:${priceId}:${sub.updatedAt.getTime()}`, sub.stripePriceId);
}

// ── Staff: refunds ────────────────────────────────────────────────────

export async function refundPayment(staff: StaffContext, input: { paymentTransactionId: string; amountCents: number; reason: string }, meta: { ipAddress?: string | null; userAgent?: string | null } = {}) {
  assertStaffPermission(staff, "admin:billing:refund");
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new BillingError("Enter a positive refund amount.", "invalid_amount");
  const txn = await db.paymentTransaction.findUnique({ where: { id: input.paymentTransactionId }, include: { refunds: true } });
  if (!txn || txn.status === "FAILED" || txn.status === "PENDING") throw new BillingError("This payment can't be refunded.", "not_refundable");
  if (!txn.stripePaymentIntentId) throw new BillingError("This payment has no provider reference to refund.", "no_reference");
  const pending = txn.refunds.filter((r) => r.status === "PENDING" || r.status === "SUCCEEDED").reduce((s, r) => s + r.amountCents, 0);
  if (input.amountCents > txn.amountCents - Math.max(pending, txn.refundedCents)) throw new BillingError("The refund is larger than the remaining refundable amount.", "too_large");
  const refund = await db.$transaction(async (tx) => {
    const r = await tx.refund.create({ data: { organizationId: txn.organizationId, paymentTransactionId: txn.id, amountCents: input.amountCents, reason: input.reason.slice(0, 500), status: "PENDING", requestedById: staff.userId } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, organizationId: txn.organizationId, action: "admin.billing.refund", targetType: "payment_transaction", targetId: txn.id, metadata: { refundId: r.id, amountCents: input.amountCents, reason: input.reason }, ...meta }, tx);
    return r;
  });
  const provider = await getPaymentProvider();
  try {
    const res = await provider.createRefund({ paymentIntentId: txn.stripePaymentIntentId, amountCents: input.amountCents, idempotencyKey: `refund:${refund.id}`, metadata: { refundId: refund.id, organizationId: txn.organizationId } });
    return db.refund.update({ where: { id: refund.id }, data: { stripeRefundId: res.id, status: mapRefundStatus(res.status) } });
  } catch (err) {
    await db.refund.update({ where: { id: refund.id }, data: { status: "FAILED" } });
    throw err;
  }
}

export function mapRefundStatus(s: string | null | undefined): "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELED" {
  return s === "succeeded" ? "SUCCEEDED" : s === "failed" ? "FAILED" : s === "canceled" ? "CANCELED" : "PENDING";
}

export async function listPaymentsForAdmin(staff: StaffContext, organizationId?: string) {
  assertStaffPermission(staff, "admin:billing:read");
  return db.paymentTransaction.findMany({
    where: organizationId ? { organizationId } : {},
    include: { organization: { select: { name: true } }, refunds: true, invoice: { select: { number: true } } },
    orderBy: { occurredAt: "desc" },
    take: 100,
  });
}

export type BillingOverview = Awaited<ReturnType<typeof getBillingOverview>>;
