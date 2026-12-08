"use client";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextField, TRI_OPTIONS } from "@/components/app/fields";
import { saveComplianceProfileAction } from "@/server/actions/compliance-profile";
import type { FactDef } from "@/lib/compliance/facts";

export function ComplianceProfileForm({ facts, values, canEdit }: { facts: FactDef[]; values: Record<string, string>; canEdit: boolean }) {
  const [, action, pending] = useAction(saveComplianceProfileAction);
  return (
    <form action={action} className="grid gap-5" data-testid="compliance-profile-form">
      <fieldset disabled={!canEdit} className="grid gap-5">
        {facts.map((f) =>
          f.kind === "boolean" ? (
            <SelectField key={f.key} name={f.key} label={f.label} hint={f.help} defaultValue={values[f.key] ?? "unknown"} options={TRI_OPTIONS} className="max-w-xl" />
          ) : (
            <TextField key={f.key} name={f.key} label={f.label} hint={f.help} type="date" defaultValue={values[f.key] ?? ""} className="max-w-xs" />
          ),
        )}
      </fieldset>
      {canEdit && <div><SubmitButton pending={pending}>Save and update my tasks</SubmitButton></div>}
    </form>
  );
}
