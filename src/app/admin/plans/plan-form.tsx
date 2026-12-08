"use client";
import { useActionState, useEffect } from "react";
import { Loader2Icon } from "lucide-react";
import { createPlanAction, updatePlanAction, type AdminFormState } from "@/server/actions/admin";
import { FEATURE_CATALOG } from "@/config/features";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

export interface PlanFormValues {
  id: string; key: string; name: string; tagline: string | null; monthlyPriceCents: number; annualPriceCents: number | null; weeklyPriceCents: number | null;
  includedVehicles: number; includedDrivers: number; extraVehicleCents: number; extraDriverCents: number;
  maxVehicles: number | null; maxDrivers: number | null; entitlements: { key: string; enabled: boolean }[];
  stripeExtraVehiclePriceId: string | null; stripeExtraDriverPriceId: string | null;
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
      <div className="grid gap-4 sm:grid-cols-4">
        <FormField id={id("maxv")} label="Max vehicles" error={e.maxVehicles} hint="Blank = no cap"><Input name="maxVehicles" type="number" min={1} defaultValue={plan.maxVehicles ?? ""} /></FormField>
        <FormField id={id("maxd")} label="Max drivers" error={e.maxDrivers} hint="Blank = no cap"><Input name="maxDrivers" type="number" min={1} defaultValue={plan.maxDrivers ?? ""} /></FormField>
        <FormField id={id("sxv")} label="Stripe extra-vehicle price ID" error={e.stripeExtraVehiclePriceId} hint="Per-unit monthly price"><Input name="stripeExtraVehiclePriceId" defaultValue={plan.stripeExtraVehiclePriceId ?? ""} className="font-mono" /></FormField>
        <FormField id={id("sxd")} label="Stripe extra-driver price ID" error={e.stripeExtraDriverPriceId} hint="Per-unit monthly price"><Input name="stripeExtraDriverPriceId" defaultValue={plan.stripeExtraDriverPriceId ?? ""} className="font-mono" /></FormField>
      </div>
      <fieldset className="grid gap-2" data-testid={`plan-features-${plan.key}`}>
        <legend className="mb-1 text-sm font-medium">Included features</legend>
        <p className="text-xs text-muted-foreground">The pricing page lists exactly these, plus the vehicle and driver limits. Only features that exist in the product can be selected.{e.features && <span className="text-destructive"> {e.features}</span>}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {FEATURE_CATALOG.map((f) => (
            <label key={f.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="features" value={f.key} defaultChecked={plan.entitlements.some((x) => x.key === f.key && x.enabled)} className="mt-0.5 size-4" />
              <span><span className="font-medium">{f.label}</span><span className="block text-xs text-muted-foreground">{f.description}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="isPurchasable" defaultChecked={plan.isPurchasable} className="size-4" /> Purchasable</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isVisible" defaultChecked={plan.isVisible} className="size-4" /> Visible on pricing page</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="highlight" defaultChecked={plan.highlight} className="size-4" /> Highlight as most popular</label>
      </div>
      <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save {plan.name}</Button>
    </form>
  );
}

export function NewPlanForm() {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(createPlanAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); else if (state.message) toast.error(state.message); }, [state]);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4 rounded-xl border border-dashed bg-card p-6" aria-label="Create a plan" data-testid="new-plan-form">
      <h2 className="text-lg font-semibold">Add a tier</h2>
      <p className="text-sm text-muted-foreground">New tiers start hidden and not purchasable. Set features, limits and Stripe price IDs, then publish.</p>
      <div className="grid gap-4 sm:grid-cols-5">
        <FormField id="np-key" label="Key" error={e.key} hint="e.g. fleet"><Input name="key" className="font-mono" /></FormField>
        <FormField id="np-name" label="Name" error={e.name}><Input name="name" /></FormField>
        <FormField id="np-price" label="Monthly price ($)" error={e.monthlyPriceCents}><Input name="monthlyPrice" inputMode="decimal" /></FormField>
        <FormField id="np-v" label="Included vehicles" error={e.includedVehicles}><Input name="includedVehicles" type="number" min={0} defaultValue={1} /></FormField>
        <FormField id="np-d" label="Included drivers" error={e.includedDrivers}><Input name="includedDrivers" type="number" min={0} defaultValue={1} /></FormField>
      </div>
      <Button type="submit" variant="outline" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Create tier</Button>
    </form>
  );
}
