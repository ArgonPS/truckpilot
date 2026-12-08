import Link from "next/link";
import { InfoIcon, LockIcon } from "lucide-react";
import { ACCESS_MESSAGES } from "@/lib/access";
import type { Entitlements } from "@/server/modules/billing";
import { formatDate } from "@/lib/format";

/** Explains read-only mode (no plan, lapsed payment, canceled) and the past-due grace period. */
export function AccessBanner({ entitlements, canManageBilling }: { entitlements: Entitlements; canManageBilling: boolean }) {
  const a = entitlements.access;
  if (a.reason === "active" || a.reason === "trialing") return null;
  const grace = a.reason === "past_due_grace";
  return (
    <div role="status" data-testid="access-banner" className={`mb-4 flex flex-col gap-2 rounded-xl border p-4 text-sm sm:flex-row sm:items-center sm:justify-between ${grace ? "border-warning/40 bg-warning-soft" : "border-accent/30 bg-accent-soft"}`}>
      <p className="flex items-start gap-2">
        {grace ? <InfoIcon className="mt-0.5 size-4 shrink-0" /> : <LockIcon className="mt-0.5 size-4 shrink-0" />}
        <span>
          {ACCESS_MESSAGES[a.reason]}
          {grace && a.graceEndsAt && <> Full access continues until {formatDate(a.graceEndsAt)}.</>}
          {a.retentionEndsAt && <> Your records are kept available until at least {formatDate(a.retentionEndsAt)}; <Link href="/app/reports" className="underline">export them anytime</Link>.</>}
        </span>
      </p>
      {canManageBilling && <Link href="/app/billing" className="shrink-0 font-semibold text-accent underline">{a.reason === "no_subscription" ? "Choose a plan" : "Go to billing"}</Link>}
    </div>
  );
}
