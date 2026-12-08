"use client";
import { useTransition } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { approveRuleVersionAction, createRuleVersionAction, setRuleActiveAction, submitRuleVersionAction } from "@/server/actions/rules-admin";

export type VersionDraft = Record<"title" | "description" | "instructions" | "subjectType" | "applicability" | "deadlineLogic" | "recurrence" | "requiredEvidence" | "reminderScheduleDays" | "sourceCitation" | "sourceUrl" | "effectiveDate", string>;

export function NewVersionForm({ ruleId, base }: { ruleId: string; base: VersionDraft }) {
  const [state, action, pending] = useAction(createRuleVersionAction.bind(null, ruleId));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" data-testid="rule-version-form">
      <TextField name="title" label="Title" defaultValue={base.title} error={e.title} className="sm:col-span-2" />
      <TextAreaField name="description" label="Description (customer-facing)" defaultValue={base.description} error={e.description} rows={3} className="sm:col-span-2" />
      <TextAreaField name="instructions" label="Instructions" defaultValue={base.instructions} error={e.instructions} rows={3} className="sm:col-span-2" />
      <SelectField name="subjectType" label="Applies to" defaultValue={base.subjectType} error={e.subjectType} options={[["ORGANIZATION", "Company"], ["DRIVER", "Each driver"], ["VEHICLE", "Each vehicle"]]} />
      <TextField name="effectiveDate" label="Effective date" type="date" defaultValue={base.effectiveDate} error={e.effectiveDate} />
      <TextAreaField name="applicability" label="Applicability (JSON condition)" defaultValue={base.applicability} error={e.applicability} rows={5} className="font-mono text-xs sm:col-span-2" hint='e.g. {"all":[{"fact":"operation.interstate","op":"eq","value":true}]}. Unknown facts make the result unknown, never a violation.' />
      <TextAreaField name="deadlineLogic" label="Deadline logic (JSON)" defaultValue={base.deadlineLogic} error={e.deadlineLogic} rows={3} className="font-mono text-xs sm:col-span-2" hint="Types: none, anchor_field, anchor_offset, relative_to_start, annual_fixed, quarterly_following_month_end, usdot_digit_schedule." />
      <TextAreaField name="recurrence" label="Recurrence (JSON, optional)" defaultValue={base.recurrence} error={e.recurrence} rows={2} className="font-mono text-xs" />
      <TextField name="reminderScheduleDays" label="Reminder days before due (comma-separated)" defaultValue={base.reminderScheduleDays} error={e.reminderScheduleDays} />
      <TextField name="requiredEvidence" label="Suggested evidence (comma-separated)" defaultValue={base.requiredEvidence} error={e.requiredEvidence} className="sm:col-span-2" />
      <TextField name="sourceCitation" label="Source citation" defaultValue={base.sourceCitation} error={e.sourceCitation} />
      <TextField name="sourceUrl" label="Official source URL" defaultValue={base.sourceUrl} error={e.sourceUrl} />
      <TextAreaField name="changeNote" label="What changed and why" error={e.changeNote} rows={2} className="sm:col-span-2" required />
      <div className="flex justify-end sm:col-span-2"><SubmitButton pending={pending}>Save as draft version</SubmitButton></div>
    </form>
  );
}

export function SubmitForReviewButton({ ruleId, versionId }: { ruleId: string; versionId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => {
      const r = await submitRuleVersionAction(ruleId, versionId);
      if (r.ok) toast.success(r.message ?? "Submitted."); else toast.error(r.message ?? "Couldn't submit.");
    })}>Submit for professional review</Button>
  );
}

export function ApproveForm({ ruleId, versionId }: { ruleId: string; versionId: string }) {
  const [state, action, pending] = useAction(approveRuleVersionAction.bind(null, ruleId, versionId));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-3 rounded-lg border border-warning/40 bg-warning-soft/40 p-3" data-testid="approve-form">
      <p className="text-xs">Record an approval only after a qualified professional (for example a DOT compliance consultant or transportation attorney) has reviewed this exact version. This makes it the current version; it does not activate the rule.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="reviewedByName" label="Reviewer full name" error={e.reviewedByName} required />
        <TextField name="reviewerCredentials" label="Reviewer qualification" error={e.reviewerCredentials} required />
      </div>
      <div className="flex items-center gap-2"><Checkbox id={`attest-${versionId}`} name="attest" /><Label htmlFor={`attest-${versionId}`}>The reviewer approved this exact version</Label></div>
      {e.attest && <p className="text-xs text-destructive">{e.attest}</p>}
      <div className="flex justify-end"><SubmitButton pending={pending} size="sm">Record approval</SubmitButton></div>
    </form>
  );
}

export function ActivationForm({ ruleId, ruleKey, active, canActivate }: { ruleId: string; ruleKey: string; active: boolean; canActivate: boolean }) {
  const [, action, pending] = useAction(setRuleActiveAction.bind(null, ruleId));
  if (active) {
    return (
      <form action={action}>
        <input type="hidden" name="active" value="false" />
        <SubmitButton pending={pending} variant="outline">Deactivate rule</SubmitButton>
      </form>
    );
  }
  if (!canActivate) return <p className="text-sm text-muted-foreground">Activation becomes available once the current version is professionally approved.</p>;
  return (
    <form action={action} className="grid gap-2" data-testid="activate-form">
      <input type="hidden" name="active" value="true" />
      <p className="text-xs text-muted-foreground">Activating sends tasks generated from this rule to every customer it applies to, starting with the next daily sync. Only activate with written owner authorization.</p>
      <TextField name="confirmKey" label={`Type ${ruleKey} to confirm`} autoComplete="off" required />
      <div><SubmitButton pending={pending} variant="destructive">Activate rule</SubmitButton></div>
    </form>
  );
}
