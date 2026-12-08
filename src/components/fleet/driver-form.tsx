"use client";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField, TRI_OPTIONS } from "@/components/app/fields";
import { saveDriverAction } from "@/server/actions/fleet";

export type DriverFormValues = Partial<Record<"firstName" | "lastName" | "email" | "phone" | "employmentStatus" | "employmentStartDate" | "licenseClass" | "licenseJurisdiction" | "licenseExpiresOn" | "medicalCertExpiresOn" | "cdlRequired" | "lastMvrReviewOn" | "lastClearinghouseQueryOn" | "notes", string>>;

export function DriverForm({ driverId, values = {}, canEdit = true }: { driverId: string | null; values?: DriverFormValues; canEdit?: boolean }) {
  const [state, action, pending] = useAction(saveDriverAction.bind(null, driverId));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-6" data-testid="driver-form">
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-primary">Driver</legend>
        <TextField name="firstName" label="First name" defaultValue={values.firstName} error={e.firstName} required autoComplete="off" />
        <TextField name="lastName" label="Last name" defaultValue={values.lastName} error={e.lastName} required autoComplete="off" />
        <TextField name="email" label="Email (optional)" type="email" defaultValue={values.email} error={e.email} />
        <TextField name="phone" label="Phone (optional)" type="tel" defaultValue={values.phone} error={e.phone} />
        <SelectField name="employmentStatus" label="Relationship" defaultValue={values.employmentStatus ?? "EMPLOYEE"} error={e.employmentStatus} options={[["EMPLOYEE", "Employee driver"], ["OWNER_OPERATOR", "Owner-operator (myself)"], ["CONTRACTOR", "Leased / contract driver"], ["TERMINATED", "No longer driving for us"]]} />
        <TextField name="employmentStartDate" label="Start date" type="date" defaultValue={values.employmentStartDate} error={e.employmentStartDate} />
      </fieldset>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-primary">License and medical</legend>
        <p className="text-xs text-muted-foreground sm:col-span-2">We don&apos;t ask for license numbers or Social Security numbers. Keep a copy of the license in the driver&apos;s documents instead.</p>
        <SelectField name="licenseClass" label="License class" defaultValue={values.licenseClass ?? ""} error={e.licenseClass} options={[["", "Not recorded"], ["A", "CDL Class A"], ["B", "CDL Class B"], ["C", "CDL Class C"], ["NON_CDL", "Non-CDL license"]]} />
        <TextField name="licenseJurisdiction" label="Issuing state" defaultValue={values.licenseJurisdiction} error={e.licenseJurisdiction} maxLength={2} placeholder="TX" className="uppercase" />
        <TextField name="licenseExpiresOn" label="License expiration" type="date" defaultValue={values.licenseExpiresOn} error={e.licenseExpiresOn} />
        <TextField name="medicalCertExpiresOn" label="Medical certificate expiration" type="date" defaultValue={values.medicalCertExpiresOn} error={e.medicalCertExpiresOn} />
        <SelectField name="cdlRequired" label="Does this driver operate vehicles that need a CDL?" defaultValue={values.cdlRequired ?? "unknown"} error={e.cdlRequired} options={TRI_OPTIONS} hint="If you're not sure, leave it. We won't assume." />
      </fieldset>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-primary">Record reviews</legend>
        <TextField name="lastMvrReviewOn" label="Last driving record (MVR) review" type="date" defaultValue={values.lastMvrReviewOn} error={e.lastMvrReviewOn} />
        <TextField name="lastClearinghouseQueryOn" label="Last Clearinghouse query" type="date" defaultValue={values.lastClearinghouseQueryOn} error={e.lastClearinghouseQueryOn} />
        <TextAreaField name="notes" label="Notes" defaultValue={values.notes} error={e.notes} rows={3} maxLength={2000} className="sm:col-span-2" />
      </fieldset>
      {canEdit && <div className="flex justify-end"><SubmitButton pending={pending}>{driverId ? "Save changes" : "Add driver"}</SubmitButton></div>}
    </form>
  );
}
