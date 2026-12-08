"use client";
import { useActionState, useEffect } from "react";
import { setSuspendedAction, type AdminFormState } from "@/server/actions/admin";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

export function SuspendForm({ organizationId, suspended }: { organizationId: string; suspended: boolean }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(setSuspendedAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); else if (state.message) toast.error(state.message); }, [state]);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="suspend" value={suspended ? "false" : "true"} />
      {!suspended && <FormField id="reason" label="Reason (recorded in audit log)"><Textarea name="reason" rows={2} required minLength={5} /></FormField>}
      <Button type="submit" variant={suspended ? "outline" : "destructive"} className="w-fit" disabled={pending}>{suspended ? "Reinstate account" : "Suspend account"}</Button>
    </form>
  );
}
