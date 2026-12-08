/**
 * Fleet-size billing rules (pure, unit-tested).
 * - Each plan includes some vehicles/drivers.
 * - If the plan has an extra-unit Stripe price, units above the included number are billed per unit,
 *   up to the plan's maximum (if any).
 * - If not, the limit is the included number plus any extras granted on the subscription.
 */
export interface FleetPlan {
  included: number;
  max: number | null;
  /** Extra units are billed automatically (a Stripe price is configured for them). */
  billable: boolean;
  /** Manually granted extras (non-billable plans only). */
  granted: number;
}

export type FleetDecision =
  | { allowed: true; billableExtra: boolean }
  | { allowed: false; reason: "max" | "included"; limit: number };

/** May the organization add one more unit when it already has `count` active ones? */
export function canAddUnit(plan: FleetPlan, count: number): FleetDecision {
  if (plan.max !== null && count >= plan.max) return { allowed: false, reason: "max", limit: plan.max };
  if (plan.billable) return { allowed: true, billableExtra: count >= plan.included };
  const limit = plan.included + plan.granted;
  return count >= limit ? { allowed: false, reason: "included", limit } : { allowed: true, billableExtra: false };
}

/** Billable extra units for the current active count (0 when extras aren't billed per unit). */
export function billableExtras(plan: FleetPlan, count: number) {
  if (!plan.billable) return 0;
  const capped = plan.max !== null ? Math.min(count, plan.max) : count;
  return Math.max(0, capped - plan.included);
}

export function fleetLimitMessage(kind: "drivers" | "vehicles", d: Extract<FleetDecision, { allowed: false }>) {
  return d.reason === "max"
    ? `Your plan allows up to ${d.limit} active ${kind}. Upgrade your plan on the Billing page to add more.`
    : `Your plan includes ${d.limit} active ${kind}. Upgrade your plan on the Billing page, or archive ${kind} you no longer use.`;
}
