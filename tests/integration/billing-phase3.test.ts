import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { __setPaymentProviderForTests } from "@/server/providers/payments";
import { getEntitlements, startSubscriptionCheckout } from "@/server/modules/billing";
import { processStripeEvent } from "@/server/modules/stripe-webhooks";
import { createDriver } from "@/server/modules/fleet";
import { exportCsv } from "@/server/modules/reports";
import { makeOrgWithOwner, subscribe } from "./helpers";
import { FakePaymentProvider, checkoutSession, evt, invoice, subscriptionObj } from "./stripe-helpers";
import type Stripe from "stripe";

const ENV = { ...process.env };
let fake: FakePaymentProvider;
const uid = () => `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
beforeAll(() => {
  process.env.STRIPE_TRUCKPILOT_PRICE_ID = "price_starter_month";
  fake = new FakePaymentProvider();
  __setPaymentProviderForTests(fake);
});
afterAll(() => {
  __setPaymentProviderForTests(null);
  process.env = { ...ENV };
});

/** An event created at a specific time (seconds offset from now), to simulate out-of-order delivery. */
const at = (e: Stripe.Event, offsetSeconds: number) => ({ ...e, created: Math.floor(Date.now() / 1000) + offsetSeconds }) as Stripe.Event;

async function paidSubscription() {
  const t = await makeOrgWithOwner(`OOO ${uid()}`);
  const res = await startSubscriptionCheckout(t.ctx, { planKey: "truckpilot", interval: "month", email: t.owner.email });
  const local = await db.subscription.findUniqueOrThrow({ where: { id: res.subscriptionId } });
  const stripeSub = `sub_test_${uid()}`;
  const ids = { orgId: t.org.id, subId: local.id, stripeSub };
  await processStripeEvent(at(evt("checkout.session.completed", checkoutSession({ id: local.stripeCheckoutSessionId!, ...ids, customer: `cus_${uid()}` })), -100), fake);
  await processStripeEvent(at(evt("invoice.paid", invoice({ id: `in_${uid()}`, ...ids })), -90), fake);
  return { ...t, ...ids };
}
const statusOf = async (id: string) => (await db.subscription.findUniqueOrThrow({ where: { id } })).status;

describe("out-of-order Stripe events", () => {
  it("ignores an older subscription update that arrives after a newer one", async () => {
    const s = await paidSubscription();
    await processStripeEvent(at(evt("customer.subscription.updated", subscriptionObj({ id: s.stripeSub, orgId: s.orgId, subId: s.subId, status: "past_due", priceId: "price_starter_month", amount: 2900 })), 10), fake);
    expect(await statusOf(s.subId)).toBe("PAST_DUE");
    // Older "active" snapshot delivered late must not undo the newer past_due state.
    await processStripeEvent(at(evt("customer.subscription.updated", subscriptionObj({ id: s.stripeSub, orgId: s.orgId, subId: s.subId, status: "active", priceId: "price_starter_month", amount: 2900 })), 5), fake);
    expect(await statusOf(s.subId)).toBe("PAST_DUE");
  });

  it("never revives a canceled subscription from a late event", async () => {
    const s = await paidSubscription();
    await processStripeEvent(at(evt("customer.subscription.deleted", subscriptionObj({ id: s.stripeSub, orgId: s.orgId, subId: s.subId, status: "canceled", priceId: "price_starter_month", amount: 2900 })), 20), fake);
    expect(await statusOf(s.subId)).toBe("CANCELED");
    await processStripeEvent(at(evt("customer.subscription.updated", subscriptionObj({ id: s.stripeSub, orgId: s.orgId, subId: s.subId, status: "active", priceId: "price_starter_month", amount: 2900 })), 30), fake);
    await processStripeEvent(at(evt("invoice.paid", invoice({ id: `in_${uid()}`, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle" })), 40), fake);
    expect(await statusOf(s.subId)).toBe("CANCELED");
    expect((await getEntitlements(s.orgId)).access.canWrite).toBe(false);
  });

  it("a payment failure delivered after the same invoice was paid changes nothing", async () => {
    const s = await paidSubscription();
    const invId = `in_${uid()}`;
    await processStripeEvent(at(evt("invoice.paid", invoice({ id: invId, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle" })), 10), fake);
    await processStripeEvent(at(evt("invoice.payment_failed", invoice({ id: invId, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle", paid: false })), 5), fake);
    expect(await statusOf(s.subId)).toBe("ACTIVE");
    expect((await db.subscription.findUniqueOrThrow({ where: { id: s.subId } })).lastPaymentFailedAt).toBeNull();
  });

  it("retried failures don't extend the grace period; payment restores access", async () => {
    const s = await paidSubscription();
    const invId = `in_${uid()}`;
    await processStripeEvent(at(evt("invoice.payment_failed", invoice({ id: invId, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle", paid: false, attempt: 1 })), 10), fake);
    const first = (await db.subscription.findUniqueOrThrow({ where: { id: s.subId } })).lastPaymentFailedAt!;
    await processStripeEvent(at(evt("invoice.payment_failed", invoice({ id: invId, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle", paid: false, attempt: 2 })), 20), fake);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: s.subId } })).lastPaymentFailedAt!.getTime()).toBe(first.getTime());
    expect((await getEntitlements(s.orgId)).access.reason).toBe("past_due_grace");
    await processStripeEvent(at(evt("invoice.paid", invoice({ id: invId, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle" })), 30), fake);
    expect(await statusOf(s.subId)).toBe("ACTIVE");
    expect((await getEntitlements(s.orgId)).access.reason).toBe("active");
  });

  it("purchase conversion events are recorded once per invoice even when Stripe redelivers", async () => {
    const s = await paidSubscription();
    const e = evt("invoice.paid", invoice({ id: `in_${uid()}`, stripeSub: s.stripeSub, orgId: s.orgId, subId: s.subId, reason: "subscription_cycle" }));
    await processStripeEvent(e, fake);
    await processStripeEvent({ ...e, id: `${e.id}_redelivered` } as Stripe.Event, fake);
    const purchases = await db.funnelEvent.findMany({ where: { organizationId: s.orgId, name: { in: ["first_payment", "renewal"] } } });
    expect(new Set(purchases.map((p) => p.dedupeKey)).size).toBe(purchases.length);
    expect(purchases.length).toBe(2); // the first invoice and this one, once each
  });
});

describe("entitlements and grace periods", () => {
  it("checkout alone grants nothing; paid access is time-limited when renewals stop arriving", async () => {
    const t = await makeOrgWithOwner(`Grace ${uid()}`);
    await startSubscriptionCheckout(t.ctx, { planKey: "truckpilot", interval: "month", email: t.owner.email });
    expect((await getEntitlements(t.org.id)).features.size).toBe(0);

    const lapsed = await makeOrgWithOwner(`Lapsed ${uid()}`);
    await subscribe(lapsed.org.id, "starter", { currentPeriodEnd: new Date(Date.now() - 10 * 86_400_000) });
    const e = await getEntitlements(lapsed.org.id);
    expect(e.access.reason).toBe("period_lapsed");
    expect(e.features.size).toBe(0);
    await expect(createDriver(lapsed.ctx, { firstName: "No", lastName: "Access" })).rejects.toThrow();
  });

  it("past-due accounts keep access for the configured grace days, then become read-only", async () => {
    const inGrace = await makeOrgWithOwner(`PD1 ${uid()}`);
    await subscribe(inGrace.org.id, "starter", { status: "PAST_DUE", lastPaymentFailedAt: new Date(Date.now() - 2 * 86_400_000) });
    expect((await getEntitlements(inGrace.org.id)).features.has("feature.fleet")).toBe(true);

    const expired = await makeOrgWithOwner(`PD2 ${uid()}`);
    await subscribe(expired.org.id, "starter", { status: "PAST_DUE", lastPaymentFailedAt: new Date(Date.now() - 20 * 86_400_000) });
    expect((await getEntitlements(expired.org.id)).access).toMatchObject({ canWrite: false, reason: "past_due_expired" });

    // The grace period is admin-configurable.
    const setting = await db.systemSetting.findUnique({ where: { key: "billing.access" } });
    await db.systemSetting.upsert({ where: { key: "billing.access" }, update: { value: { pastDueGraceDays: 30, periodEndGraceDays: 3, readOnlyRetentionDays: 90, fleetLimitMode: "warn" } }, create: { key: "billing.access", value: { pastDueGraceDays: 30, periodEndGraceDays: 3, readOnlyRetentionDays: 90, fleetLimitMode: "warn" } } });
    try {
      const { clearSettingsCache } = await import("@/server/settings");
      clearSettingsCache();
      expect((await getEntitlements(expired.org.id)).access.reason).toBe("past_due_grace");
    } finally {
      if (setting) await db.systemSetting.update({ where: { key: "billing.access" }, data: { value: setting.value as object } });
      else await db.systemSetting.delete({ where: { key: "billing.access" } });
      const { clearSettingsCache } = await import("@/server/settings");
      clearSettingsCache();
    }
  });

  it("canceled customers keep read-only access to view and export their records", async () => {
    const t = await makeOrgWithOwner(`Canceled ${uid()}`);
    const sub = await subscribe(t.org.id, "starter");
    await createDriver(t.ctx, { firstName: "Kept", lastName: "Record" });
    await db.subscription.update({ where: { id: sub.id }, data: { status: "CANCELED", canceledAt: new Date() } });
    const e = await getEntitlements(t.org.id);
    expect(e.access.reason).toBe("canceled");
    expect(e.access.retentionEndsAt!.getTime()).toBeGreaterThan(Date.now() + 80 * 86_400_000);
    expect(await exportCsv(t.ctx, "drivers")).toContain("Kept");
    await expect(createDriver(t.ctx, { firstName: "New", lastName: "Driver" })).rejects.toThrow();
  });
});
