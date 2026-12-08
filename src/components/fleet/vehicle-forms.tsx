"use client";
import { useRef, useState, useTransition } from "react";
import { Trash2Icon } from "lucide-react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField, TRI_OPTIONS } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { addInspectionAction, addMaintenanceAction, assignDriverAction, deleteMaintenanceAction, saveVehicleAction } from "@/server/actions/fleet";

export type VehicleFormValues = Partial<Record<"type" | "unitNumber" | "vin" | "make" | "model" | "year" | "registrationJurisdiction" | "licensePlate" | "registrationExpiresOn" | "inspectionExpiresOn" | "insuranceExpiresOn" | "odometerMiles" | "gvwrPounds" | "iftaQualified" | "irpApportioned" | "notes", string>>;

export function VehicleForm({ vehicleId, values = {}, canEdit = true }: { vehicleId: string | null; values?: VehicleFormValues; canEdit?: boolean }) {
  const [state, action, pending] = useAction(saveVehicleAction.bind(null, vehicleId));
  const [type, setType] = useState(values.type ?? "TRACTOR");
  const e = state.errors ?? {};
  const trailer = type === "TRAILER";
  return (
    <form action={action} className="grid gap-6" data-testid="vehicle-form">
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-primary">Unit</legend>
        <SelectField name="type" label="Type" value={type} onChange={(ev) => setType(ev.target.value)} error={e.type} options={[["TRACTOR", "Tractor"], ["STRAIGHT_TRUCK", "Straight truck"], ["TRAILER", "Trailer"], ["OTHER", "Other"]]} />
        <TextField name="unitNumber" label="Unit number" defaultValue={values.unitNumber} error={e.unitNumber} hint="Your own fleet number. Add this or the VIN." />
        <TextField name="vin" label="VIN" defaultValue={values.vin} error={e.vin} maxLength={17} className="uppercase" autoComplete="off" />
        <TextField name="year" label="Year" inputMode="numeric" defaultValue={values.year} error={e.year} maxLength={4} />
        <TextField name="make" label="Make" defaultValue={values.make} error={e.make} />
        <TextField name="model" label="Model" defaultValue={values.model} error={e.model} />
        <TextField name="gvwrPounds" label="GVWR (lbs)" inputMode="numeric" defaultValue={values.gvwrPounds} error={e.gvwrPounds} hint="From the door-jamb label. Used only to tailor your checklist." />
        {!trailer && <TextField name="odometerMiles" label="Odometer (miles)" inputMode="numeric" defaultValue={values.odometerMiles} error={e.odometerMiles} />}
      </fieldset>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-primary">Registration, inspection and insurance</legend>
        <TextField name="licensePlate" label="Plate" defaultValue={values.licensePlate} error={e.licensePlate} />
        <TextField name="registrationJurisdiction" label="Registration state" defaultValue={values.registrationJurisdiction} error={e.registrationJurisdiction} maxLength={2} className="uppercase" />
        <TextField name="registrationExpiresOn" label="Registration expiration" type="date" defaultValue={values.registrationExpiresOn} error={e.registrationExpiresOn} />
        <TextField name="inspectionExpiresOn" label="Next periodic inspection due" type="date" defaultValue={values.inspectionExpiresOn} error={e.inspectionExpiresOn} />
        <TextField name="insuranceExpiresOn" label="Insurance expiration" type="date" defaultValue={values.insuranceExpiresOn} error={e.insuranceExpiresOn} />
        {!trailer && <SelectField name="iftaQualified" label="Is this an IFTA qualified vehicle?" defaultValue={values.iftaQualified ?? "unknown"} error={e.iftaQualified} options={TRI_OPTIONS} />}
        {!trailer && <SelectField name="irpApportioned" label="Apportioned (IRP) plates?" defaultValue={values.irpApportioned ?? "unknown"} error={e.irpApportioned} options={TRI_OPTIONS} />}
        <TextAreaField name="notes" label="Notes" defaultValue={values.notes} error={e.notes} rows={3} maxLength={2000} className="sm:col-span-2" />
      </fieldset>
      {canEdit && <div className="flex justify-end"><SubmitButton pending={pending}>{vehicleId ? "Save changes" : "Add vehicle"}</SubmitButton></div>}
    </form>
  );
}

export function AssignDriverForm({ vehicleId, drivers, current }: { vehicleId: string; drivers: { id: string; label: string }[]; current: string }) {
  const [, action, pending] = useAction(assignDriverAction.bind(null, vehicleId));
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <SelectField name="driverId" label="Assigned driver" defaultValue={current} options={[["", "Unassigned"], ...drivers.map((d) => [d.id, d.label] as const)]} className="flex-1" />
      <SubmitButton pending={pending} variant="secondary">Save</SubmitButton>
    </form>
  );
}

export function MaintenanceForm({ vehicleId }: { vehicleId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useAction(addMaintenanceAction.bind(null, vehicleId), { onSuccess: () => ref.current?.reset() });
  const e = state.errors ?? {};
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="maintenance-form">
      <TextField name="performedOn" label="Date" type="date" error={e.performedOn} required />
      <SelectField name="category" label="Type of work" error={e.category} options={[["preventive", "Preventive maintenance"], ["oil", "Oil change"], ["tires", "Tires"], ["brakes", "Brakes"], ["lights", "Lights"], ["repair", "Repair"], ["other", "Other"]]} />
      <TextField name="description" label="Description" error={e.description} required className="sm:col-span-2" />
      <TextField name="vendor" label="Shop / vendor" error={e.vendor} />
      <TextField name="odometerMiles" label="Odometer" inputMode="numeric" error={e.odometerMiles} />
      <TextField name="costDollars" label="Cost ($)" inputMode="decimal" error={e.costDollars} />
      <TextField name="nextDueOn" label="Next service due" type="date" error={e.nextDueOn} hint="Adds a reminder." />
      <div className="flex justify-end sm:col-span-2 lg:col-span-4"><SubmitButton pending={pending} variant="secondary">Add record</SubmitButton></div>
    </form>
  );
}

export function InspectionForm({ vehicleId }: { vehicleId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useAction(addInspectionAction.bind(null, vehicleId), { onSuccess: () => ref.current?.reset() });
  const e = state.errors ?? {};
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="inspection-form">
      <SelectField name="kind" label="Inspection" error={e.kind} options={[["annual_periodic", "Annual / periodic"], ["roadside", "Roadside"], ["pre_trip", "Pre-trip"], ["post_trip", "Post-trip"], ["other", "Other"]]} />
      <TextField name="inspectedOn" label="Date" type="date" error={e.inspectedOn} required />
      <SelectField name="result" label="Result" error={e.result} options={[["", "Not recorded"], ["passed", "Passed"], ["passed_with_defects", "Passed, defects noted"], ["failed", "Failed"], ["out_of_service", "Placed out of service"]]} />
      <TextField name="nextDueOn" label="Next due" type="date" error={e.nextDueOn} hint="For periodic inspections this updates the unit's due date." />
      <TextField name="inspectorName" label="Inspector / shop" error={e.inspectorName} />
      <TextField name="notes" label="Notes" error={e.notes} className="sm:col-span-2 lg:col-span-3" />
      <div className="flex justify-end sm:col-span-2 lg:col-span-4"><SubmitButton pending={pending} variant="secondary">Add inspection</SubmitButton></div>
    </form>
  );
}

export function DeleteMaintenanceButton({ vehicleId, recordId }: { vehicleId: string; recordId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="icon" aria-label="Delete record" disabled={pending} onClick={() => start(async () => {
      const r = await deleteMaintenanceAction(vehicleId, recordId);
      if (r.ok) toast.success(r.message ?? "Deleted."); else toast.error(r.message ?? "Couldn't delete.");
    })}>
      <Trash2Icon />
    </Button>
  );
}
