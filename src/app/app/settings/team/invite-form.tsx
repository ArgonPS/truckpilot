"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { Loader2Icon, UserPlusIcon } from "lucide-react";
import { inviteMemberAction, type FormState } from "@/server/actions/organization";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

export function InviteForm({ canInviteOwner }: { canInviteOwner: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteMemberAction, { ok: false });
  const [role, setRole] = useState("org.fleet_manager");
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) { toast.success(state.message ?? "Invitation sent"); formRef.current?.reset(); }
    else if (state.message) toast.error(state.message);
  }, [state]);
  return (
    <form ref={formRef} action={action} className="grid gap-4 rounded-xl border bg-card p-6">
      <h2 className="font-semibold">Invite a team member</h2>
      <div className="grid gap-4 sm:grid-cols-[1.5fr_1fr]">
        <FormField id="invite-email" label="Email" error={state.errors?.email}><Input name="email" type="email" required /></FormField>
        <FormField id="invite-role" label="Role" error={state.errors?.roleKey}>
          <NativeSelect name="roleKey" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="org.fleet_manager">Fleet manager</option>
            <option value="org.driver">Driver</option>
            {canInviteOwner && <option value="org.owner">Owner</option>}
          </NativeSelect>
        </FormField>
      </div>
      {role === "org.fleet_manager" && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="grantBilling" className="size-4" /> Allow this fleet manager to view billing</label>
      )}
      <Button type="submit" className="w-fit" disabled={pending}>{pending ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />} Send invitation</Button>
    </form>
  );
}
