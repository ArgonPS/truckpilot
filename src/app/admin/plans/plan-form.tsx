"use client";
import { useActionState, useEffect } from "react";
import { Loader2Icon } from "lucide-react";
import { updatePlanAction, type AdminFormState } from "@/server/actions/admin";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

export interface PlanFormValues {
  id: string; key: string; name: string; tagline: string | null; monthlyPriceCents: number; annualPriceCents: number | null; weeklyPriceCents: number | null;
  includedVehicles: number; includedDrivers: number; extraVehicleCents: number; extraDriverCents: number; featureBullets: string[];
  isPurchasable: boolean; isVisible: boolean; highlight: boolean; subscriberCount: number;
  stripeMonthlyPriceId: string | null; stripeAnnualPriceId: string | null;
}
const d = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

export function PlanForm({ plan }: { plan: PlanFormValues }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(updatePlanAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); else if (state.message) toast.error(state.message); }, [state]);
  const e = state.errors ?? {};
  const id = (n: string) => `${plan.key}-${n}`;
  return (
    <form action={action} className="grid gap-4 rounded-xl border bg-card p-6" aria-label={`Edit ${plan.name} plan`}>
      <input type="hidden" name="id" value={plan.id} />
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{plan.name} <span className="font-mono text-xs text-muted-foreground">{plan.key}</span></h2><span className="text-xs text-muted-foreground">{plan.subscriberCount} subscription(s)</span></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={id("name")} label="Name" error={e.name}><Input name="name" defaultValue={plan.name} /></FormField>
        <FormField id={id("tagline")} label="Tagline" error={e.tagline}><Input name="tagline" defaultValue={plan.tagline ?? ""} /></FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id={id("monthly")} label="Monthly price ($)" error={e.monthlyPriceCents}><Input name="monthlyPrice" defaultValue={d(plan.monthlyPriceCents)} inputMode="decimal" /></FormField>
        <FormField id={id("annual")} label="Annual price ($)" error={e.annualPriceCents} hint="Blank = not offered"><Input name="annualPrice" defaultValue={d(plan.annualPriceCents)} inputMode="decimal" /></FormField>
        <FormField id={id("weekly")} label="Weekly price ($)" error={e.weeklyPriceCents} hint="Blank = not offered"><Input name="weeklyPrice" defaultValue={d(plan.weeklyPriceCents)} inputMode="decimal" /></FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <FormField id={id("incv")} label="Included vehicles" error={e.includedVehicles}><Input name="includedVehicles" type="number" min={0} defaultValue={plan.includedVehicles} /></FormField>
        <FormField id={id("incd")} label="Included drivers" error={e.includedDrivers}><Input name="includedDrivers" type="number" min={0} defaultValue={plan.includedDrivers} /></FormField>
        <FormField id={id("xv")} label="Extra vehicle ($/mo)" error={e.extraVehicleCents}><Input name="extraVehiclePrice" defaultValue={d(plan.extraVehicleCents)} inputMode="decimal" /></FormField>
        <FormField id={id("xd")} label="Extra driver ($/mo)" error={e.extraDriverCents}><Input name="extraDriverPrice" defaultValue={d(plan.extraDriverCents)} inputMode="decimal" /></FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={id("spm")} label="Stripe monthly price ID" error={e.stripeMonthlyPriceId} hint="price_… from Stripe (test mode). Blank = env fallback."><Input name="stripeMonthlyPriceId" defaultValue={plan.stripeMonthlyPriceId ?? ""} className="font-mono" /></FormField>
        <FormField id={id("spa")} label="Stripe annual price ID" error={e.stripeAnnualPriceId} hint="Must match the annual price above."><Input name="stripeAnnualPriceId" defaultValue={plan.stripeAnnualPriceId ?? ""} className="font-mono" /></FormField>
      </div>
      <FormField id={id("features")} label="Feature bullets (one per line)" error={e.featureBullets}><Textarea name="featureBullets" rows={6} defaultValue={plan.featureBullets.join("\n")} /></FormField>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="isPurchasable" defaultChecked={plan.isPurchasable} className="size-4" /> Purchasable</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isVisible" defaultChecked={plan.isVisible} className="size-4" /> Visible on pricing page</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="highlight" defaultChecked={plan.highlight} className="size-4" /> Highlight as most popular</label>
      </div>
      <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save {plan.name}</Button>
    </form>
  );
}
