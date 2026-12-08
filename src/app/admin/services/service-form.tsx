"use client";
import { useActionState, useEffect } from "react";
import { Loader2Icon } from "lucide-react";
import { updateServiceAction, type AdminFormState } from "@/server/actions/admin";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/sonner";

export interface ServiceFormValues {
  id: string; slug: string; name: string; summary: string; priceCents: number; governmentFeeNote: string | null; freeOfficialAlternative: string | null;
  processingEstimate: string | null; refundTerms: string; availability: string; isRegulated: boolean; providerName: string | null; orderCount: number;
}

export function ServiceForm({ s }: { s: ServiceFormValues }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(updateServiceAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); else if (state.message) toast.error(state.message); }, [state]);
  const e = state.errors ?? {};
  const id = (n: string) => `${s.slug}-${n}`;
  return (
    <details className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer items-center justify-between gap-3 p-4">
        <span className="font-medium">{s.name}</span>
        <span className="flex items-center gap-2">
          {s.isRegulated && <Badge variant="warning">Regulated</Badge>}
          <Badge variant={s.availability === "AVAILABLE" ? "success" : "secondary"}>{s.availability.replace("_", " ").toLowerCase()}</Badge>
          <span className="w-20 text-right text-sm">${(s.priceCents / 100).toFixed(2)}</span>
        </span>
      </summary>
      <form action={action} className="grid gap-4 border-t p-6">
        <input type="hidden" name="id" value={s.id} />
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
          <FormField id={id("name")} label="Name" error={e.name}><Input name="name" defaultValue={s.name} /></FormField>
          <FormField id={id("price")} label="Service fee ($)" error={e.priceCents}><Input name="price" defaultValue={(s.priceCents / 100).toFixed(2)} inputMode="decimal" /></FormField>
          <FormField id={id("availability")} label="Availability" error={e.availability}>
            <NativeSelect name="availability" defaultValue={s.availability}><option value="AVAILABLE">Available</option><option value="COMING_SOON">Coming soon</option><option value="DISABLED">Disabled</option></NativeSelect>
          </FormField>
        </div>
        <FormField id={id("summary")} label="Summary" error={e.summary}><Textarea name="summary" rows={2} defaultValue={s.summary} /></FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id={id("gov")} label="Government fee disclosure" error={e.governmentFeeNote}><Textarea name="governmentFeeNote" rows={2} defaultValue={s.governmentFeeNote ?? ""} /></FormField>
          <FormField id={id("free")} label="Free official alternative" error={e.freeOfficialAlternative}><Textarea name="freeOfficialAlternative" rows={2} defaultValue={s.freeOfficialAlternative ?? ""} /></FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id={id("proc")} label="Processing estimate" error={e.processingEstimate}><Input name="processingEstimate" defaultValue={s.processingEstimate ?? ""} /></FormField>
          <FormField id={id("refund")} label="Refund terms" error={e.refundTerms}><Textarea name="refundTerms" rows={2} defaultValue={s.refundTerms} /></FormField>
        </div>
        {s.isRegulated && !s.providerName && <p className="text-xs text-warning">Regulated service: assign an authorized provider before it can be made available.</p>}
        <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save service</Button>
      </form>
    </details>
  );
}
