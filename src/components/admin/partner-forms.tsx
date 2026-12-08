"use client";
import { useState, useTransition } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { recordLegalReviewAction, rotatePostbackSecretAction, saveManualConversionAction, savePartnerAction } from "@/server/actions/partners";

type P = { id: string; slug: string; name: string; category: string; description: string; eligibility: string | null; offerSummary: string | null; commissionNote: string | null; applicationUrl: string; trackingUrlTemplate: string | null; logoUrl: string | null; disclosure: string; requiresLicensedReferral: boolean; status: string; sortOrder: number } | null;

const DISCLOSURE = "TruckPilot Pro may receive a referral fee if you sign up through this link. We don't share your information with this partner.";

export function PartnerForm({ partner, categories }: { partner: P; categories: readonly string[] }) {
  const [state, action, pending] = useAction(savePartnerAction.bind(null, partner?.id ?? null));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="partner-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Name" defaultValue={partner?.name} required error={e.name} />
        <TextField name="slug" label="Slug" defaultValue={partner?.slug} required error={e.slug} />
        <TextField name="category" label="Category" defaultValue={partner?.category ?? categories[0]} list="partner-categories" required error={e.category} />
        <datalist id="partner-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <SelectField name="status" label="Status" defaultValue={partner?.status ?? "DRAFT"} options={[["DRAFT", "Draft"], ["IN_REVIEW", "In review"], ["PUBLISHED", "Published"], ["ARCHIVED", "Archived"]]} />
        <TextField name="applicationUrl" label="Partner website or application link" type="url" defaultValue={partner?.applicationUrl} required error={e.applicationUrl} />
        <TextField name="trackingUrlTemplate" label="Tracking link (optional)" defaultValue={partner?.trackingUrlTemplate ?? ""} hint="Use {click_id} where the partner expects your click ID" error={e.trackingUrlTemplate} />
        <TextField name="offerSummary" label="Offer summary (optional)" defaultValue={partner?.offerSummary ?? ""} hint="Only offers the partner has confirmed in writing" />
        <TextField name="sortOrder" label="Sort order" type="number" defaultValue={partner?.sortOrder ?? 0} />
      </div>
      <TextAreaField name="description" label="Description" defaultValue={partner?.description} rows={3} required error={e.description} />
      <TextAreaField name="eligibility" label="Who it's for (optional)" defaultValue={partner?.eligibility ?? ""} rows={2} />
      <TextAreaField name="disclosure" label="Disclosure shown with the offer" defaultValue={partner?.disclosure ?? DISCLOSURE} rows={2} required error={e.disclosure} />
      <TextAreaField name="commissionNote" label="Internal commission note" defaultValue={partner?.commissionNote ?? ""} rows={2} hint="Not shown to customers" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresLicensedReferral" defaultChecked={partner?.requiresLicensedReferral ?? false} /> Needs a licensed referral (for example insurance). Requires a recorded legal review before publishing.</label>
      <SubmitButton pending={pending} className="w-fit">Save partner</SubmitButton>
    </form>
  );
}

export function LegalReviewForm({ id }: { id: string }) {
  const [state, action, pending] = useAction(recordLegalReviewAction.bind(null, id));
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <TextField name="reviewer" label="Reviewed by (name, firm)" required error={state.errors?.form} />
      <SubmitButton pending={pending} variant="outline">Record legal review</SubmitButton>
    </form>
  );
}

export function RotateSecretButton({ id }: { id: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2">
      <Button variant="outline" className="w-fit" disabled={pending} onClick={() => start(async () => {
        const r = await rotatePostbackSecretAction(id);
        if (r.ok && r.secret) { setSecret(r.secret); toast.success(r.message); } else toast.error(r.message);
      })}>Create new postback secret</Button>
      {secret && <code className="rounded bg-muted p-2 text-xs break-all" data-testid="postback-secret">{secret}</code>}
    </div>
  );
}

export function ManualConversionForm({ partners }: { partners: { id: string; name: string }[] }) {
  const [state, action, pending] = useAction(saveManualConversionAction);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3" data-testid="conversion-form">
      <SelectField name="partnerId" label="Partner" options={partners.map((p) => [p.id, p.name] as const)} />
      <TextField name="externalReference" label="Partner reference" required error={e.externalReference} />
      <SelectField name="status" label="Status" defaultValue="CONFIRMED" options={[["REFERRED", "Referred"], ["CONFIRMED", "Confirmed"], ["REJECTED", "Rejected"]]} />
      <TextField name="commission" label="Commission (USD)" inputMode="decimal" error={e.commission} />
      <SelectField name="payoutStatus" label="Payout" defaultValue="UNPAID" options={[["UNPAID", "Unpaid"], ["PENDING", "Pending"], ["PAID", "Paid"], ["VOID", "Void"]]} />
      <SubmitButton pending={pending} className="self-end">Save conversion</SubmitButton>
    </form>
  );
}
