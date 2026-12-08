"use client";
import { useActionState, useState } from "react";
import { Loader2Icon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  cancelSubscriptionAction, changePlanAction, openPortalAction, resumeSubscriptionAction, startCheckoutAction, type BillingActionState,
} from "@/server/actions/billing";
import { pushEvent } from "@/lib/datalayer";

export function CheckoutPlanCard({ planKey, name, tagline, features, interval, priceLabel, highlight, disabledReason, disclosure }: {
  planKey: string; name: string; tagline: string | null; features: string[]; interval: "month" | "year"; priceLabel: string;
  highlight: boolean; disabledReason: string | null; disclosure: string;
}) {
  const [state, action, pending] = useActionState<BillingActionState, FormData>(startCheckoutAction, { ok: false });
  return (
    <form action={action} onSubmit={() => pushEvent("begin_checkout", { plan: planKey, interval })} className={cn("flex flex-col rounded-2xl border bg-card p-5", highlight && "border-accent ring-1 ring-accent")} data-testid={`checkout-${planKey}`}>
      <h3 className="font-semibold text-primary">{name}</h3>
      {tagline && <p className="text-xs text-muted-foreground">{tagline}</p>}
      <p className="mt-3 text-2xl font-bold text-primary">{priceLabel}</p>
      <ul className="mt-3 flex-1 list-disc space-y-1 pl-5 text-sm">{features.slice(0, 6).map((f) => <li key={f}>{f}</li>)}</ul>
      <input type="hidden" name="planKey" value={planKey} />
      <input type="hidden" name="interval" value={interval} />
      {disabledReason ? (
        <p className="mt-4 rounded-md bg-muted p-2 text-center text-xs text-muted-foreground">{disabledReason}</p>
      ) : (
        <>
          <label className="mt-4 flex items-start gap-2 text-xs">
            <input type="checkbox" name="agree" className="mt-0.5 size-4" required />
            <span>{disclosure}</span>
          </label>
          <Button type="submit" variant={highlight ? "accent" : "default"} className="mt-3" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <LockIcon />} Continue to secure checkout
          </Button>
        </>
      )}
      {state.message && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{state.message}</p>}
    </form>
  );
}

export function CurrentPlanActions({ cancelAtPeriodEnd, hasCustomer, paymentsReady }: { cancelAtPeriodEnd: boolean; hasCustomer: boolean; paymentsReady: boolean }) {
  const [portalState, portal, portalPending] = useActionState<BillingActionState>(openPortalAction, { ok: false });
  const [cancelState, cancel, cancelPending] = useActionState<BillingActionState, FormData>(async (p, f) => {
    const r = await cancelSubscriptionAction(p, f);
    if (r.ok) toast.success(r.message);
    return r;
  }, { ok: false });
  const [resumeState, resume, resumePending] = useActionState<BillingActionState>(async () => {
    const r = await resumeSubscriptionAction();
    if (r.ok) toast.success(r.message);
    return r;
  }, { ok: false });
  const [showCancel, setShowCancel] = useState(false);
  const msg = portalState.message ?? (cancelState.ok ? null : cancelState.message) ?? (resumeState.ok ? null : resumeState.message);
  return (
    <div className="mt-5 grid gap-3">
      <div className="flex flex-wrap gap-2">
        {hasCustomer && paymentsReady && (
          <form action={portal}><Button type="submit" variant="outline" disabled={portalPending}>{portalPending && <Loader2Icon className="animate-spin" />} Manage payment method &amp; invoices</Button></form>
        )}
        {paymentsReady && (cancelAtPeriodEnd ? (
          <form action={resume}><Button type="submit" variant="outline" disabled={resumePending}>Keep my subscription</Button></form>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setShowCancel((v) => !v)} aria-expanded={showCancel}>Cancel subscription</Button>
        ))}
      </div>
      {showCancel && !cancelAtPeriodEnd && (
        <form action={cancel} className="grid gap-2 rounded-lg border p-4" data-testid="cancel-form">
          <p className="text-sm">Your plan stays active until the end of the current billing period, and you won&apos;t be charged again. You can resubscribe anytime.</p>
          <label className="text-sm font-medium" htmlFor="cancel-reason">Anything we could do better? (optional)</label>
          <Textarea id="cancel-reason" name="reason" maxLength={500} rows={2} />
          <div><Button type="submit" variant="destructive" disabled={cancelPending}>{cancelPending && <Loader2Icon className="animate-spin" />} Cancel at period end</Button></div>
        </form>
      )}
      {msg && <p role="alert" className="text-sm font-medium text-destructive">{msg}</p>}
    </div>
  );
}

export function ChangePlanButton({ planKey, planName, interval, disclosure }: { planKey: string; planName: string; interval: "month" | "year"; disclosure: string }) {
  const [state, action, pending] = useActionState<BillingActionState, FormData>(async (p, f) => {
    const r = await changePlanAction(p, f);
    if (r.ok) toast.success(r.message);
    return r;
  }, { ok: false });
  const [open, setOpen] = useState(false);
  if (!open) return <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>Switch to {planName}</Button>;
  return (
    <form action={action} className="grid w-full gap-2 rounded-lg border p-3 text-xs sm:w-auto sm:max-w-sm">
      <input type="hidden" name="planKey" value={planKey} />
      <input type="hidden" name="interval" value={interval} />
      <p>{disclosure} The change applies now and the difference is prorated.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>Confirm switch to {planName}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Not now</Button>
      </div>
      {state.message && !state.ok && <p role="alert" className="font-medium text-destructive">{state.message}</p>}
      {state.ok && <Badge variant="success">Requested</Badge>}
    </form>
  );
}
