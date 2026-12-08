import "server-only";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { getEntitlements } from "@/server/modules/billing";
import { getPaymentProvider, PaymentsDisabledError } from "@/server/providers/payments";
import { getSetting } from "@/server/settings";
import { billableExtras, canAddUnit, fleetLimitMessage, type FleetPlan } from "@/lib/fleet-billing";
import { logger } from "@/lib/logger";

export class FleetLimitError extends Error {
  constructor(readonly kind: string, message: string) {
    super(message);
    this.name = "FleetLimitError";
  }
}

export const countActive = (orgId: string) => Promise.all([
  db.vehicle.count({ where: { organizationId: orgId, status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } } }),
  db.driver.count({ where: { organizationId: orgId, status: "ACTIVE" } }),
]).then(([vehicles, drivers]) => ({ vehicles, drivers }));

async function liveSubscription(orgId: string) {
  return db.subscription.findFirst({ where: { organizationId: orgId, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } }, include: { plan: true }, orderBy: { createdAt: "desc" } });
}

type Sub = NonNullable<Awaited<ReturnType<typeof liveSubscription>>>;

export function fleetPlans(sub: Sub): { vehicles: FleetPlan; drivers: FleetPlan } {
  const p = sub.plan;
  return {
    // A plan "sells" extra units when it has a per-unit price. Stripe quantities sync once the price ID is set.
    vehicles: { included: p.includedVehicles, max: p.maxVehicles, billable: p.extraVehicleCents > 0, granted: p.extraVehicleCents > 0 ? 0 : sub.extraVehicles },
    drivers: { included: p.includedDrivers, max: p.maxDrivers, billable: p.extraDriverCents > 0, granted: p.extraDriverCents > 0 ? 0 : sub.extraDrivers },
  };
}

/** Usage summary for the billing page. */
export async function getFleetUsage(orgId: string) {
  const [sub, counts] = await Promise.all([liveSubscription(orgId), countActive(orgId)]);
  if (!sub) return null;
  const plans = fleetPlans(sub);
  return {
    vehicles: { count: counts.vehicles, ...plans.vehicles, extras: billableExtras(plans.vehicles, counts.vehicles), unitCents: sub.plan.extraVehicleCents },
    drivers: { count: counts.drivers, ...plans.drivers, extras: billableExtras(plans.drivers, counts.drivers), unitCents: sub.plan.extraDriverCents },
    syncedAt: sub.fleetUsageSyncedAt,
  };
}

/**
 * Called before a driver/vehicle becomes active. In "enforce" mode an addition beyond the plan is
 * refused; in "warn" mode it is allowed (the billing page shows the overage); "off" skips the check.
 */
export async function assertCanAddUnit(orgId: string, kind: "drivers" | "vehicles") {
  const { fleetLimitMode } = await getSetting("billing.access");
  if (fleetLimitMode !== "enforce") return;
  const ent = await getEntitlements(orgId);
  if (!ent.access.canWrite) return; // writes are already refused elsewhere
  const sub = await liveSubscription(orgId);
  if (!sub) return;
  const counts = await countActive(orgId);
  const d = canAddUnit(fleetPlans(sub)[kind], counts[kind]);
  if (!d.allowed) throw new FleetLimitError(kind, fleetLimitMessage(kind, d));
}

/**
 * Keeps the Stripe add-on quantities (extra vehicles/drivers) equal to actual usage. Runs after fleet
 * changes and daily. Prorated by Stripe. Skipped when payments are disabled or the plan has no per-unit price.
 */
export async function syncFleetUsage(orgId: string) {
  const sub = await liveSubscription(orgId);
  if (!sub?.stripeSubscriptionId) return { skipped: "no_subscription" as const };
  const base = fleetPlans(sub);
  const plans = {
    vehicles: { ...base.vehicles, billable: base.vehicles.billable && !!sub.plan.stripeExtraVehiclePriceId },
    drivers: { ...base.drivers, billable: base.drivers.billable && !!sub.plan.stripeExtraDriverPriceId },
  };
  if ((base.vehicles.billable && !plans.vehicles.billable) || (base.drivers.billable && !plans.drivers.billable)) {
    logger.warn("billing.extra_price_id_missing", { planKey: sub.plan.key });
  }
  if (!plans.vehicles.billable && !plans.drivers.billable) return { skipped: "not_billable" as const };
  const counts = await countActive(orgId);
  const want = { vehicles: billableExtras(plans.vehicles, counts.vehicles), drivers: billableExtras(plans.drivers, counts.drivers) };
  const items: { priceId: string; itemId: string | null; quantity: number }[] = [];
  if (plans.vehicles.billable && (want.vehicles !== sub.extraVehicles || !sub.stripeExtraVehicleItemId)) items.push({ priceId: sub.plan.stripeExtraVehiclePriceId!, itemId: sub.stripeExtraVehicleItemId, quantity: want.vehicles });
  if (plans.drivers.billable && (want.drivers !== sub.extraDrivers || !sub.stripeExtraDriverItemId)) items.push({ priceId: sub.plan.stripeExtraDriverPriceId!, itemId: sub.stripeExtraDriverItemId, quantity: want.drivers });
  // Nothing billed yet and nothing to bill: don't create zero-quantity items.
  const needed = items.filter((i) => i.itemId || i.quantity > 0);
  if (!needed.length) {
    await db.subscription.update({ where: { id: sub.id }, data: { fleetUsageSyncedAt: new Date() } });
    return { skipped: "in_sync" as const };
  }
  const provider = await getPaymentProvider();
  let ids: Record<string, string>;
  try {
    ids = await provider.setAddOnQuantities(sub.stripeSubscriptionId, needed, `fleet:${sub.id}:${want.vehicles}:${want.drivers}:${sub.extraVehicles}:${sub.extraDrivers}`);
  } catch (err) {
    if (err instanceof PaymentsDisabledError) return { skipped: "payments_disabled" as const };
    throw err;
  }
  await db.$transaction(async (tx) => {
    await tx.subscription.update({
      where: { id: sub.id },
      data: {
        ...(plans.vehicles.billable ? { extraVehicles: want.vehicles, stripeExtraVehicleItemId: ids[sub.plan.stripeExtraVehiclePriceId!] ?? sub.stripeExtraVehicleItemId } : {}),
        ...(plans.drivers.billable ? { extraDrivers: want.drivers, stripeExtraDriverItemId: ids[sub.plan.stripeExtraDriverPriceId!] ?? sub.stripeExtraDriverItemId } : {}),
        fleetUsageSyncedAt: new Date(),
      },
    });
    await writeAuditLog({ organizationId: orgId, action: "billing.fleet_usage_synced", targetType: "subscription", targetId: sub.id, metadata: { extraVehicles: want.vehicles, extraDrivers: want.drivers } }, tx);
  });
  return { synced: true as const, ...want };
}

export async function syncFleetUsageQuietly(orgId: string) {
  try {
    await syncFleetUsage(orgId);
  } catch (err) {
    logger.error("billing.fleet_sync_failed", { err: String(err) });
  }
}

/** Daily: re-sync every live subscription whose plan bills extra units. */
export async function syncAllFleetUsage() {
  const subs = await db.subscription.findMany({
    where: { status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] }, stripeSubscriptionId: { not: null }, plan: { OR: [{ stripeExtraVehiclePriceId: { not: null } }, { stripeExtraDriverPriceId: { not: null } }] } },
    select: { organizationId: true },
    distinct: ["organizationId"],
  });
  let synced = 0, failed = 0;
  for (const s of subs) {
    try {
      const r = await syncFleetUsage(s.organizationId);
      if ("synced" in r) synced++;
    } catch {
      failed++;
    }
  }
  return { checked: subs.length, synced, failed };
}
