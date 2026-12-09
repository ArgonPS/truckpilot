import "server-only";
import type Stripe from "stripe";
import type { Prisma, SubscriptionStatus } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { recordFunnelEvent } from "@/server/modules/funnel";
import { mapRefundStatus, planForPriceId } from "@/server/modules/billing";
import { isLivePaymentsAllowed, type PaymentProvider } from "@/server/providers/payments";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { brand } from "@/config/brand";
import { formatCents, formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";

/**
 * Verified Stripe webhook processing.
 * - Idempotent: each event id is stored once in webhook_events; replays of processed events are no-ops,
 *   and every write is an upsert keyed by a Stripe id, so concurrent deliveries converge.
 * - Paid entitlements are only activated by signature-verified payment events.
 * - Only a minimal payload is stored (no customer names, emails or card details).
 * - Live-mode events are ignored unless live payments are explicitly enabled.
 */
export type WebhookOutcome = { status: "processed" | "duplicate" | "ignored"; type: string };

type PendingEmail = () => Promise<unknown>;

const STATUS_MAP: Record<string, SubscriptionStatus> = {
  active: "ACTIVE", trialing: "TRIALING", past_due: "PAST_DUE", canceled: "CANCELED", unpaid: "UNPAID",
  incomplete: "INCOMPLETE", incomplete_expired: "CANCELED", paused: "PAUSED",
};
const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);
const fromUnix = (s: number | null | undefined) => (s ? new Date(s * 1000) : null);

/**
 * Out-of-order protection. Stripe does not guarantee delivery order, so each subscription remembers the
 * creation time of the newest event that changed its state. Older events still record facts (invoices,
 * payments) but never roll the subscription state back. A canceled subscription is terminal in Stripe
 * and is never revived by a late event.
 */
const LIVE: SubscriptionStatus[] = ["ACTIVE", "TRIALING", "PAST_DUE"];
function isStale(sub: { lastStripeEventAt: Date | null }, eventAt: Date) {
  return Boolean(sub.lastStripeEventAt && eventAt < sub.lastStripeEventAt);
}
const newer = (a: Date | null, b: Date) => (a && a > b ? a : b);

export async function processStripeEvent(event: Stripe.Event, provider: PaymentProvider): Promise<WebhookOutcome> {
  const obj = event.data.object as { id?: string; object?: string };
  const minimal = { id: event.id, type: event.type, created: event.created, livemode: event.livemode, object: obj.object ?? null, objectId: obj.id ?? null } as Prisma.InputJsonValue;
  const existing = await db.webhookEvent.findUnique({ where: { provider_externalId: { provider: "stripe", externalId: event.id } } });
  if (existing && (existing.status === "PROCESSED" || existing.status === "IGNORED")) return { status: "duplicate", type: event.type };
  const record = existing
    ? await db.webhookEvent.update({ where: { id: existing.id }, data: { attempts: { increment: 1 } } })
    : await db.webhookEvent.upsert({
        where: { provider_externalId: { provider: "stripe", externalId: event.id } },
        update: { attempts: { increment: 1 } },
        create: { provider: "stripe", externalId: event.id, type: event.type, payload: minimal, attempts: 1 },
      });

  if (event.livemode && !(await isLivePaymentsAllowed())) {
    await db.webhookEvent.update({ where: { id: record.id }, data: { status: "IGNORED", processedAt: new Date(), error: "live event while live payments are disabled" } });
    logger.warn("stripe.live_event_ignored", { type: event.type });
    return { status: "ignored", type: event.type };
  }

  const emails: PendingEmail[] = [];
  try {
    const handled = await handle(event, provider, emails, new Date(event.created * 1000));
    await db.webhookEvent.update({ where: { id: record.id }, data: { status: handled ? "PROCESSED" : "IGNORED", processedAt: new Date(), error: null } });
  } catch (err) {
    await db.webhookEvent.update({ where: { id: record.id }, data: { status: "FAILED", error: String(err).slice(0, 1000) } });
    throw err; // non-2xx → Stripe retries with backoff
  }
  for (const send of emails) {
    try {
      await send();
    } catch (err) {
      logger.warn("stripe.email_failed", { type: event.type, err: String(err) });
    }
  }
  return { status: "processed", type: event.type };
}

async function handle(event: Stripe.Event, provider: PaymentProvider, emails: PendingEmail[], eventAt: Date): Promise<boolean> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await onCheckoutCompleted(event.data.object, event.livemode, eventAt);
      return true;
    case "checkout.session.expired":
      await onCheckoutExpired(event.data.object);
      return true;
    case "invoice.paid":
      await onInvoicePaid(event.data.object, event.livemode, provider, emails, eventAt);
      return true;
    case "invoice.payment_failed":
      await onInvoiceFailed(event.data.object, event.livemode, emails, eventAt);
      return true;
    case "customer.subscription.created":
    case "customer.subscription.updated":
      await syncSubscription(event.data.object, eventAt);
      return true;
    case "customer.subscription.deleted":
      await onSubscriptionDeleted(event.data.object, event.livemode, emails, eventAt);
      return true;
    case "charge.refunded":
      await onChargeRefunded(event.data.object);
      return true;
    case "refund.created":
    case "refund.updated":
      await onRefund(event.data.object, event.livemode);
      return true;
    default:
      return false;
  }
}

async function billingContacts(organizationId: string) {
  const owners = await db.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE", role: { key: "org.owner" } },
    select: { user: { select: { email: true, name: true } } },
  });
  return owners.flatMap((o) => (o.user ? [o.user] : []));
}

async function findLocalSubscription(stripeSubscriptionId: string | null, metadata: Record<string, string> | null | undefined) {
  if (stripeSubscriptionId) {
    const byStripe = await db.subscription.findUnique({ where: { stripeSubscriptionId }, include: { plan: true } });
    if (byStripe) return byStripe;
  }
  const localId = metadata?.subscriptionId;
  if (localId && /^[0-9a-f-]{36}$/i.test(localId)) {
    const byMeta = await db.subscription.findUnique({ where: { id: localId }, include: { plan: true } });
    if (byMeta && (!metadata?.organizationId || byMeta.organizationId === metadata.organizationId)) {
      if (stripeSubscriptionId && !byMeta.stripeSubscriptionId) {
        await db.subscription.update({ where: { id: byMeta.id }, data: { stripeSubscriptionId } });
      }
      return byMeta;
    }
  }
  return null;
}

async function onCheckoutCompleted(s: Stripe.Checkout.Session, livemode: boolean, eventAt: Date) {
  const orgId = s.metadata?.organizationId;
  if (!orgId) return;
  const customerId = idOf(s.customer);
  if (customerId) await db.organization.updateMany({ where: { id: orgId, stripeCustomerId: null }, data: { stripeCustomerId: customerId } });

  if (s.mode === "subscription") {
    const sub = await findLocalSubscription(idOf(s.subscription), s.metadata);
    if (!sub || sub.organizationId !== orgId) return;
    const paid = s.payment_status === "paid" || s.payment_status === "no_payment_required";
    await db.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          stripeSubscriptionId: idOf(s.subscription) ?? sub.stripeSubscriptionId, livemode,
          ...(paid && sub.status === "INCOMPLETE" ? { status: "ACTIVE", activatedAt: sub.activatedAt ?? new Date(), lastStripeEventAt: newer(sub.lastStripeEventAt, eventAt) } : {}),
        },
      });
      // Any other abandoned checkout attempts for this org are closed.
      await tx.subscription.updateMany({ where: { organizationId: orgId, status: "INCOMPLETE", id: { not: sub.id } }, data: { status: "CANCELED", cancellationReason: "superseded_checkout" } });
      if (paid) await tx.organization.updateMany({ where: { id: orgId, status: "ONBOARDING" }, data: { status: "ACTIVE" } });
      await writeAuditLog({ action: "billing.checkout.completed", organizationId: orgId, targetType: "subscription", targetId: sub.id, metadata: { paid, livemode } }, tx);
    });
    return;
  }

  if (s.mode === "payment" && s.metadata?.serviceOrderId) {
    if (s.payment_status !== "paid") return;
    const order = await db.serviceOrder.findUnique({ where: { id: s.metadata.serviceOrderId } });
    if (!order || order.organizationId !== orgId) return;
    const pi = idOf(s.payment_intent);
    await db.$transaction(async (tx) => {
      await tx.serviceOrder.updateMany({ where: { id: order.id, status: "PAYMENT_PENDING" }, data: { status: "ORDER_RECEIVED" } });
      if (pi) {
        await tx.paymentTransaction.upsert({
          where: { stripePaymentIntentId: pi },
          update: { status: "SUCCEEDED" },
          create: { organizationId: orgId, kind: "service_order", status: "SUCCEEDED", amountCents: s.amount_total ?? order.priceCents, stripePaymentIntentId: pi, serviceOrderId: order.id, livemode },
        });
      }
      await recordFunnelEvent({ name: "one_time_purchase", dedupeKey: `purchase:${s.id}`, organizationId: orgId, valueCents: s.amount_total ?? order.priceCents, currency: "usd", livemode, properties: { serviceOrderId: order.id } }, tx);
      await writeAuditLog({ action: "billing.service_order.paid", organizationId: orgId, targetType: "service_order", targetId: order.id }, tx);
    });
  }
}

async function onCheckoutExpired(s: Stripe.Checkout.Session) {
  if (s.mode !== "subscription") return;
  await db.subscription.updateMany({ where: { stripeCheckoutSessionId: s.id, status: "INCOMPLETE" }, data: { status: "CANCELED", cancellationReason: "checkout_expired" } });
}

function invoiceSubscriptionRef(inv: Stripe.Invoice) {
  const details = inv.parent?.subscription_details ?? null;
  return { stripeSubscriptionId: idOf(details?.subscription ?? null), metadata: (details?.metadata ?? null) as Record<string, string> | null };
}

function invoicePeriod(inv: Stripe.Invoice) {
  const line = inv.lines?.data?.[0];
  return { start: fromUnix(line?.period?.start ?? inv.period_start), end: fromUnix(line?.period?.end ?? inv.period_end) };
}

async function upsertInvoice(tx: Prisma.TransactionClient, inv: Stripe.Invoice, organizationId: string, subscriptionId: string | null, status: "PAID" | "OPEN", livemode: boolean) {
  const period = invoicePeriod(inv);
  const data = {
    organizationId, subscriptionId, number: inv.number, status, subtotalCents: inv.subtotal, totalCents: inv.total, amountPaidCents: inv.amount_paid,
    taxCents: Math.max(0, inv.total - inv.subtotal), hostedInvoiceUrl: inv.hosted_invoice_url ?? null, periodStart: period.start, periodEnd: period.end,
    billingReason: inv.billing_reason ?? null, livemode, issuedAt: fromUnix(inv.created) ?? new Date(),
  };
  return tx.invoice.upsert({ where: { stripeInvoiceId: inv.id! }, update: data, create: { ...data, stripeInvoiceId: inv.id! } });
}

async function onInvoicePaid(inv: Stripe.Invoice, livemode: boolean, provider: PaymentProvider, emails: PendingEmail[], eventAt: Date) {
  const ref = invoiceSubscriptionRef(inv);
  const sub = await findLocalSubscription(ref.stripeSubscriptionId, ref.metadata);
  if (!sub) {
    logger.warn("stripe.invoice_paid_unmatched", { invoice: inv.id });
    return;
  }
  const paymentIntentId = inv.amount_paid > 0 ? await provider.getInvoicePaymentIntentId(inv.id!) : null;
  const period = invoicePeriod(inv);
  const isFirst = inv.billing_reason === "subscription_create" || !sub.activatedAt;
  // The payment is always recorded; the subscription state only moves forward.
  const mayChangeState = sub.status !== "CANCELED" && !isStale(sub, eventAt);
  if (!mayChangeState) logger.warn("stripe.invoice_paid_state_skipped", { invoice: inv.id, status: sub.status });
  const result = await db.$transaction(async (tx) => {
    const invoice = await upsertInvoice(tx, inv, sub.organizationId, sub.id, "PAID", livemode);
    let txn = null;
    if (inv.amount_paid > 0) {
      const existingByPi = paymentIntentId ? await tx.paymentTransaction.findUnique({ where: { stripePaymentIntentId: paymentIntentId } }) : null;
      const data = { organizationId: sub.organizationId, kind: "subscription", status: "SUCCEEDED" as const, amountCents: inv.amount_paid, currency: inv.currency, invoiceId: invoice.id, stripePaymentIntentId: paymentIntentId, failureCode: null, failureMessage: null, livemode, occurredAt: fromUnix(inv.status_transitions?.paid_at) ?? new Date() };
      txn = existingByPi
        ? await tx.paymentTransaction.update({ where: { id: existingByPi.id }, data: { ...data, stripeInvoiceId: inv.id } })
        : await tx.paymentTransaction.upsert({ where: { stripeInvoiceId: inv.id! }, update: data, create: { ...data, stripeInvoiceId: inv.id } });
    }
    if (mayChangeState) {
      // Close any other live subscription first (one live subscription per organization).
      await tx.subscription.updateMany({
        where: { organizationId: sub.organizationId, id: { not: sub.id }, status: { in: LIVE } },
        data: { status: "CANCELED", canceledAt: new Date(), cancellationReason: "replaced" },
      });
      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: "ACTIVE", activatedAt: sub.activatedAt ?? new Date(), lastPaymentFailedAt: null, livemode, lastStripeEventAt: newer(sub.lastStripeEventAt, eventAt),
          stripeSubscriptionId: sub.stripeSubscriptionId ?? ref.stripeSubscriptionId,
          ...(period.start ? { currentPeriodStart: period.start } : {}),
          ...(period.end && (!sub.currentPeriodEnd || period.end > sub.currentPeriodEnd) ? { currentPeriodEnd: period.end } : {}),
        },
      });
      await tx.organization.updateMany({ where: { id: sub.organizationId, status: "ONBOARDING" }, data: { status: "ACTIVE" } });
    } else if (!sub.activatedAt) {
      await tx.subscription.update({ where: { id: sub.id }, data: { activatedAt: new Date() } });
    }
    await recordFunnelEvent(
      {
        name: isFirst ? "first_payment" : "renewal", dedupeKey: `purchase:${inv.id}`, organizationId: sub.organizationId,
        valueCents: inv.amount_paid, currency: inv.currency, livemode, properties: { plan: sub.plan.key, interval: sub.interval, billingReason: inv.billing_reason ?? null },
      },
      tx,
    );
    await writeAuditLog({ action: "billing.invoice.paid", organizationId: sub.organizationId, targetType: "invoice", targetId: invoice.id, metadata: { amountCents: inv.amount_paid, livemode } }, tx);
    return { invoice, txn };
  });
  const contacts = await billingContacts(sub.organizationId);
  const intervalWord = sub.interval === "YEAR" ? "year" : sub.interval === "WEEK" ? "week" : "month";
  for (const c of contacts) {
    if (isFirst) {
      emails.push(() => sendTemplatedEmail("subscription_confirmed", c.email, { name: c.name, planName: sub.plan.name, amount: formatCents(sub.unitPriceCents), interval: intervalWord, billingUrl: `${brand.url}/app/billing` }, { idempotencyKey: `sub_confirmed:${sub.id}:${c.email}` }));
    }
    if (inv.amount_paid > 0) {
      emails.push(() => sendTemplatedEmail("payment_receipt", c.email, {
        name: c.name, amount: formatCents(inv.amount_paid), description: `${sub.plan.name} plan`, date: formatDate(result.txn?.occurredAt ?? new Date(), { dateStyle: "medium" }),
        invoiceUrl: inv.hosted_invoice_url ?? `${brand.url}/app/billing`,
      }, { idempotencyKey: `receipt:${inv.id}:${c.email}`, allowExternalLinks: true }));
    }
  }
}

async function onInvoiceFailed(inv: Stripe.Invoice, livemode: boolean, emails: PendingEmail[], eventAt: Date) {
  const ref = invoiceSubscriptionRef(inv);
  const sub = await findLocalSubscription(ref.stripeSubscriptionId, ref.metadata);
  if (!sub) return;
  // A failure that arrives after the same invoice was paid is history, not news.
  const alreadyPaid = await db.invoice.findFirst({ where: { stripeInvoiceId: inv.id!, status: "PAID" }, select: { id: true } });
  if (alreadyPaid) {
    logger.info("stripe.invoice_failed_after_paid", { invoice: inv.id });
    return;
  }
  const mayChangeState = sub.status !== "CANCELED" && !isStale(sub, eventAt);
  await db.$transaction(async (tx) => {
    const invoice = await upsertInvoice(tx, inv, sub.organizationId, sub.id, "OPEN", livemode);
    const existing = await tx.paymentTransaction.findUnique({ where: { stripeInvoiceId: inv.id! } });
    if (!existing) {
      await tx.paymentTransaction.create({
        data: { organizationId: sub.organizationId, kind: "subscription", status: "FAILED", amountCents: inv.amount_due, currency: inv.currency, invoiceId: invoice.id, stripeInvoiceId: inv.id, failureMessage: "Payment failed", livemode },
      });
    } else if (existing.status !== "SUCCEEDED") {
      await tx.paymentTransaction.update({ where: { id: existing.id }, data: { status: "FAILED", occurredAt: new Date() } });
    }
    // A failed renewal moves an active plan to past due. Access continues for the configured grace
    // period, counted from the first failure (retries don't extend it).
    if (mayChangeState && (sub.status === "ACTIVE" || sub.status === "TRIALING")) {
      await tx.subscription.update({ where: { id: sub.id }, data: { status: "PAST_DUE", lastPaymentFailedAt: eventAt, lastStripeEventAt: newer(sub.lastStripeEventAt, eventAt) } });
    } else if (mayChangeState && !sub.lastPaymentFailedAt) {
      await tx.subscription.update({ where: { id: sub.id }, data: { lastPaymentFailedAt: eventAt } });
    }
    await recordFunnelEvent({ name: "payment_failed", dedupeKey: `payment_failed:${inv.id}:${inv.attempt_count}`, organizationId: sub.organizationId, valueCents: inv.amount_due, currency: inv.currency, livemode, properties: { attempt: inv.attempt_count } }, tx);
    await writeAuditLog({ action: "billing.invoice.payment_failed", organizationId: sub.organizationId, targetType: "invoice", targetId: invoice.id, metadata: { attempt: inv.attempt_count } }, tx);
  });
  for (const c of await billingContacts(sub.organizationId)) {
    emails.push(() => sendTemplatedEmail("payment_failed", c.email, { name: c.name, amount: formatCents(inv.amount_due), billingUrl: `${brand.url}/app/billing` }, { idempotencyKey: `payment_failed:${inv.id}:${inv.attempt_count}:${c.email}` }));
  }
}

async function syncSubscription(s: Stripe.Subscription, eventAt: Date) {
  const sub = await findLocalSubscription(s.id, s.metadata);
  if (!sub) {
    logger.warn("stripe.subscription_unmatched", { subscription: s.id });
    return;
  }
  if (isStale(sub, eventAt)) {
    logger.info("stripe.subscription_event_stale", { subscription: s.id, eventAt: eventAt.toISOString() });
    return;
  }
  if (sub.status === "CANCELED" && STATUS_MAP[s.status] !== "CANCELED") {
    logger.warn("stripe.subscription_revive_blocked", { subscription: s.id, remote: s.status });
    return;
  }
  // The plan price may not be the first item once extra vehicles or drivers are on the subscription.
  let planItem: (typeof s.items.data)[number] | undefined;
  let mapped: Awaited<ReturnType<typeof planForPriceId>> = null;
  for (const candidate of s.items.data) {
    const candidatePriceId = candidate.price?.id;
    if (!candidatePriceId) continue;
    const found = await planForPriceId(candidatePriceId);
    if (found) {
      planItem = candidate;
      mapped = found;
      break;
    }
  }
  const item = planItem ?? s.items.data[0];
  const priceId = planItem?.price?.id ?? null;
  const status = STATUS_MAP[s.status] ?? sub.status;
  // A subscription only becomes ACTIVE here if Stripe says it is active (which requires a paid first invoice).
  const data: Prisma.SubscriptionUpdateInput = {
    status,
    cancelAtPeriodEnd: Boolean(s.cancel_at_period_end || s.cancel_at),
    canceledAt: fromUnix(s.canceled_at),
    currentPeriodStart: fromUnix(item?.current_period_start) ?? sub.currentPeriodStart,
    currentPeriodEnd: fromUnix(item?.current_period_end) ?? sub.currentPeriodEnd,
    livemode: s.livemode,
    lastStripeEventAt: newer(sub.lastStripeEventAt, eventAt),
    // Past due → active (payment recovered) clears the failure; a new failure starts a new grace period.
    ...(status !== "PAST_DUE" ? { lastPaymentFailedAt: null } : !sub.lastPaymentFailedAt ? { lastPaymentFailedAt: eventAt } : {}),
    ...(status === "ACTIVE" && !sub.activatedAt ? { activatedAt: new Date() } : {}),
  };
  if (priceId && priceId !== sub.stripePriceId) {
    data.stripePriceId = priceId;
    if (item?.price?.unit_amount !== null && item?.price?.unit_amount !== undefined) data.unitPriceCents = item.price.unit_amount;
    if (mapped) {
      data.plan = { connect: { id: mapped.plan.id } };
      data.interval = mapped.interval;
    }
  }
  await db.$transaction(async (tx) => {
    if (LIVE.includes(status)) {
      await tx.subscription.updateMany({ where: { organizationId: sub.organizationId, id: { not: sub.id }, status: { in: LIVE } }, data: { status: "CANCELED", canceledAt: new Date(), cancellationReason: "replaced" } });
    }
    await tx.subscription.update({ where: { id: sub.id }, data });
    if (mapped && mapped.plan.id !== sub.planId) {
      await writeAuditLog({ action: "billing.subscription.plan_changed", organizationId: sub.organizationId, targetType: "subscription", targetId: sub.id, metadata: { from: sub.plan.key, to: mapped.plan.key } }, tx);
    }
  });
}

async function onSubscriptionDeleted(s: Stripe.Subscription, livemode: boolean, emails: PendingEmail[], eventAt: Date) {
  const sub = await findLocalSubscription(s.id, s.metadata);
  if (!sub) return;
  if (sub.status === "CANCELED" && sub.canceledAt) return; // already recorded (duplicate or replaced)
  const endedAt = fromUnix(s.ended_at) ?? fromUnix(s.canceled_at) ?? new Date();
  await db.$transaction(async (tx) => {
    // Deletion is final and always wins, even over newer-looking local state.
    await tx.subscription.update({ where: { id: sub.id }, data: { status: "CANCELED", canceledAt: endedAt, cancelAtPeriodEnd: false, lastStripeEventAt: newer(sub.lastStripeEventAt, eventAt) } });
    await recordFunnelEvent({ name: "cancellation", dedupeKey: `cancellation:${s.id}`, organizationId: sub.organizationId, livemode, properties: { plan: sub.plan.key, reason: s.cancellation_details?.reason ?? null } }, tx);
    await writeAuditLog({ action: "billing.subscription.ended", organizationId: sub.organizationId, targetType: "subscription", targetId: sub.id }, tx);
  });
  for (const c of await billingContacts(sub.organizationId)) {
    emails.push(() => sendTemplatedEmail("subscription_canceled", c.email, { name: c.name, planName: sub.plan.name, endDate: formatDate(endedAt, { dateStyle: "medium" }), billingUrl: `${brand.url}/app/billing` }, { idempotencyKey: `canceled:${s.id}:${c.email}` }));
  }
}

async function onChargeRefunded(ch: Stripe.Charge) {
  const pi = idOf(ch.payment_intent);
  if (!pi) return;
  const txn = await db.paymentTransaction.findUnique({ where: { stripePaymentIntentId: pi } });
  if (!txn) return;
  const refunded = Math.min(ch.amount_refunded, txn.amountCents);
  await db.paymentTransaction.update({
    where: { id: txn.id },
    data: { refundedCents: refunded, status: refunded >= txn.amountCents ? "REFUNDED" : refunded > 0 ? "PARTIALLY_REFUNDED" : txn.status },
  });
}

async function onRefund(r: Stripe.Refund, livemode: boolean) {
  const pi = idOf(r.payment_intent);
  const txn = pi ? await db.paymentTransaction.findUnique({ where: { stripePaymentIntentId: pi } }) : null;
  if (!txn) return;
  const status = mapRefundStatus(r.status);
  const localId = r.metadata?.refundId;
  await db.$transaction(async (tx) => {
    const byStripe = await tx.refund.findUnique({ where: { stripeRefundId: r.id } });
    const byLocal = !byStripe && localId && /^[0-9a-f-]{36}$/i.test(localId) ? await tx.refund.findUnique({ where: { id: localId } }) : null;
    const target = byStripe ?? byLocal;
    if (target) {
      await tx.refund.update({ where: { id: target.id }, data: { status, stripeRefundId: r.id } });
    } else {
      // Refund issued directly in the Stripe Dashboard: record it.
      await tx.refund.create({ data: { organizationId: txn.organizationId, paymentTransactionId: txn.id, amountCents: r.amount, status, stripeRefundId: r.id, reason: r.reason ?? "Issued in Stripe Dashboard" } });
    }
    if (status === "SUCCEEDED") {
      await recordFunnelEvent({ name: "refund", dedupeKey: `refund:${r.id}`, organizationId: txn.organizationId, valueCents: r.amount, currency: r.currency, livemode, properties: { paymentTransactionId: txn.id } }, tx);
    }
  });
}

/** Reconciliation: re-sync local subscriptions from Stripe (cron). Repairs missed or out-of-order webhooks. */
export async function reconcileSubscriptions(provider: PaymentProvider, limit = 200) {
  const subs = await db.subscription.findMany({
    where: { stripeSubscriptionId: { not: null }, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE", "INCOMPLETE", "UNPAID"] } },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });
  let synced = 0;
  const errors: string[] = [];
  for (const s of subs) {
    try {
      const remote = await provider.retrieveSubscription(s.stripeSubscriptionId!);
      // A fresh fetch is authoritative: it is newer than any event already applied.
      await syncSubscription(remote, new Date());
      synced++;
    } catch (err) {
      errors.push(`${s.id}: ${String(err).slice(0, 200)}`);
    }
  }
  // Abandoned checkouts older than 2 days are closed locally.
  const expired = await db.subscription.updateMany({
    where: { status: "INCOMPLETE", stripeSubscriptionId: null, createdAt: { lt: new Date(Date.now() - 2 * 86_400_000) } },
    data: { status: "CANCELED", cancellationReason: "checkout_abandoned" },
  });
  return { checked: subs.length, synced, closedAbandoned: expired.count, errors };
}
