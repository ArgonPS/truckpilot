/**
 * Subscription access rules (pure, unit-tested). Paid features need a subscription whose payment
 * has been confirmed. A failed renewal keeps access for a configurable grace period; after that, and
 * after cancellation, the account is read-only so the customer can still view and export records.
 */
export type SubscriptionLike = {
  status: "INCOMPLETE" | "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "UNPAID" | "PAUSED";
  activatedAt: Date | null;
  currentPeriodEnd: Date | null;
  lastPaymentFailedAt: Date | null;
  canceledAt: Date | null;
  updatedAt: Date;
};

export interface AccessRules { pastDueGraceDays: number; periodEndGraceDays: number; readOnlyRetentionDays: number }

export type AccessReason =
  | "active" | "trialing" | "past_due_grace" | "past_due_expired" | "unpaid" | "period_lapsed" | "canceled" | "no_subscription";

export interface AccessState {
  canWrite: boolean;
  reason: AccessReason;
  graceEndsAt: Date | null;
  retentionEndsAt: Date | null;
}

const DAY = 86_400_000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/**
 * @param live   the organization's newest ACTIVE/TRIALING/PAST_DUE subscription, if any
 * @param latest the newest subscription that was ever paid (activatedAt set), used for retention
 */
export function computeAccess(live: SubscriptionLike | null, latest: SubscriptionLike | null, rules: AccessRules, now = new Date()): AccessState {
  if (live) {
    if (live.status === "PAST_DUE") {
      const graceEndsAt = addDays(live.lastPaymentFailedAt ?? live.updatedAt, rules.pastDueGraceDays);
      return now < graceEndsAt
        ? { canWrite: true, reason: "past_due_grace", graceEndsAt, retentionEndsAt: null }
        : { canWrite: false, reason: "past_due_expired", graceEndsAt, retentionEndsAt: null };
    }
    if (live.status === "ACTIVE" || live.status === "TRIALING") {
      // A renewal that never arrived (missed webhooks or failed sync) must not grant access forever.
      if (live.currentPeriodEnd && now > addDays(live.currentPeriodEnd, rules.periodEndGraceDays)) {
        return { canWrite: false, reason: "period_lapsed", graceEndsAt: addDays(live.currentPeriodEnd, rules.periodEndGraceDays), retentionEndsAt: null };
      }
      return { canWrite: true, reason: live.status === "ACTIVE" ? "active" : "trialing", graceEndsAt: null, retentionEndsAt: null };
    }
  }
  if (latest && latest.activatedAt) {
    const ended = latest.canceledAt ?? latest.updatedAt;
    return { canWrite: false, reason: latest.status === "UNPAID" ? "unpaid" : "canceled", graceEndsAt: null, retentionEndsAt: addDays(ended, rules.readOnlyRetentionDays) };
  }
  return { canWrite: false, reason: "no_subscription", graceEndsAt: null, retentionEndsAt: null };
}

export const ACCESS_MESSAGES: Record<AccessReason, string> = {
  active: "",
  trialing: "",
  past_due_grace: "Your last payment didn't go through. Update your payment method to keep full access.",
  past_due_expired: "Your account is read-only because payment is overdue. Update your payment method to restore full access.",
  unpaid: "Your account is read-only because the subscription is unpaid. You can still view and export your records.",
  period_lapsed: "We couldn't confirm your latest renewal, so your account is read-only for now. Check your billing page or contact support.",
  canceled: "Your subscription has ended. Your records stay available read-only so you can view and export them.",
  no_subscription: "Choose a plan to start adding drivers, vehicles, documents and tasks.",
};
