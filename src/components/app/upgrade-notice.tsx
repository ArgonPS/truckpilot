import Link from "next/link";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FEATURE_BY_KEY } from "@/config/features";

/** Shown in place of a module when the plan doesn't include it (or the account is read-only). */
export function UpgradeNotice({ feature, canManageBilling, readOnly = false }: { feature: string; canManageBilling: boolean; readOnly?: boolean }) {
  const f = FEATURE_BY_KEY.get(feature);
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center" data-testid="upgrade-notice">
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent"><LockIcon className="size-5" /></div>
      <h2 className="font-semibold text-primary">{readOnly ? "Your account is read-only" : `${f?.label ?? "This feature"} isn't on your plan`}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{readOnly ? "Choose or renew a plan to make changes." : f?.description}</p>
      {canManageBilling ? <Button className="mt-4" asChild><Link href="/app/billing">See plans</Link></Button> : <p className="mt-3 text-xs text-muted-foreground">Ask your company owner about upgrading.</p>}
    </div>
  );
}
