"use client";
import { useActionState, useEffect } from "react";
import { Loader2Icon } from "lucide-react";
import { updateOrganizationAction, type FormState } from "@/server/actions/organization";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

interface Org { name: string; usdotNumber: string | null; phone: string | null; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null }

export function CompanyForm({ org, canEdit }: { org: Org; canEdit: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateOrganizationAction, { ok: false });
  useEffect(() => { if (state.ok && state.message) toast.success(state.message); }, [state]);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4 rounded-xl border bg-card p-6">
      <fieldset disabled={!canEdit || pending} className="grid gap-4">
        <FormField id="name" label="Company name" error={e.name}><Input name="name" defaultValue={org.name} required /></FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="usdotNumber" label="USDOT number" error={e.usdotNumber}><Input name="usdotNumber" defaultValue={org.usdotNumber ?? ""} inputMode="numeric" /></FormField>
          <FormField id="phone" label="Phone" error={e.phone}><Input name="phone" defaultValue={org.phone ?? ""} type="tel" /></FormField>
        </div>
        <FormField id="addressLine1" label="Street address" error={e.addressLine1}><Input name="addressLine1" defaultValue={org.addressLine1 ?? ""} /></FormField>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="city" label="City" error={e.city}><Input name="city" defaultValue={org.city ?? ""} /></FormField>
          <FormField id="state" label="State" error={e.state}><Input name="state" defaultValue={org.state ?? ""} maxLength={2} /></FormField>
          <FormField id="postalCode" label="ZIP" error={e.postalCode}><Input name="postalCode" defaultValue={org.postalCode ?? ""} /></FormField>
        </div>
      </fieldset>
      {canEdit ? (
        <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save changes</Button>
      ) : (
        <p className="text-sm text-muted-foreground">Only owners can edit the company profile.</p>
      )}
    </form>
  );
}
