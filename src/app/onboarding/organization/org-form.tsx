"use client";
import { useActionState } from "react";
import { Loader2Icon } from "lucide-react";
import { createOrganizationAction, type FormState } from "@/server/actions/organization";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export function OrgForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createOrganizationAction, { ok: false });
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4">
      <FormField id="name" label="Company name" error={e.name}><Input name="name" required autoComplete="organization" /></FormField>
      <FormField id="usdotNumber" label="USDOT number (optional)" error={e.usdotNumber} hint="Leave blank if you don't have one yet."><Input name="usdotNumber" inputMode="numeric" /></FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="city" label="City" error={e.city}><Input name="city" autoComplete="address-level2" /></FormField>
        <FormField id="state" label="State" error={e.state}><Input name="state" maxLength={2} placeholder="TX" autoComplete="address-level1" /></FormField>
      </div>
      <Button type="submit" variant="accent" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Create organization</Button>
    </form>
  );
}
