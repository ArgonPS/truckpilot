"use client";
import { Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { deleteDocumentAction, updateDocumentAction } from "@/server/actions/documents";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import type { Option } from "./uploader";

export function DocumentMetaForm({ doc, drivers, vehicles, dqItems, canEdit }: {
  doc: { id: string; title: string; category: string; description: string | null; expiresOn: string; driverId: string | null; vehicleId: string | null; dqItemKey: string | null };
  drivers: Option[]; vehicles: Option[]; dqItems: Option[]; canEdit: boolean;
}) {
  const [state, action, pending] = useAction(updateDocumentAction.bind(null, doc.id));
  const [deleting, startDelete] = useTransition();
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4">
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <TextField name="title" label="Title" defaultValue={doc.title} error={e.title} required maxLength={160} className="sm:col-span-2" />
        <SelectField name="category" label="Category" defaultValue={doc.category} error={e.category} options={Object.entries(DOCUMENT_CATEGORY_LABELS)} />
        <TextField name="expiresOn" label="Expiration date" type="date" defaultValue={doc.expiresOn} error={e.expiresOn} hint="Reminders are sent before this date." />
        {drivers.length > 0 && <SelectField name="driverId" label="Driver" defaultValue={doc.driverId ?? ""} error={e.driverId} options={[["", "None"], ...drivers.map((d) => [d.id, d.label] as const)]} />}
        {vehicles.length > 0 && <SelectField name="vehicleId" label="Vehicle" defaultValue={doc.vehicleId ?? ""} error={e.vehicleId} options={[["", "None"], ...vehicles.map((v) => [v.id, v.label] as const)]} />}
        {doc.driverId && <SelectField name="dqItemKey" label="Driver file item" defaultValue={doc.dqItemKey ?? ""} error={e.dqItemKey} options={[["", "Not part of the driver file"], ...dqItems.map((i) => [i.id, i.label] as const)]} hint="Files this document in the driver's qualification file checklist." />}
        <TextAreaField name="description" label="Notes" defaultValue={doc.description ?? ""} error={e.description} maxLength={1000} rows={3} className="sm:col-span-2" />
      </fieldset>
      {canEdit && (
        <div className="flex flex-wrap justify-between gap-2">
          <ConfirmDialog
            trigger={<Button type="button" variant="outline" className="text-destructive"><Trash2Icon /> Delete</Button>}
            title="Delete this document?"
            description="It will be removed from your vault and its tasks will no longer use it as evidence. Deleted files are kept in secure storage for the retention period, then purged."
            confirmLabel="Delete document"
            destructive
            pending={deleting}
            onConfirm={() => startDelete(async () => {
              const r = await deleteDocumentAction(doc.id);
              if (r && !r.ok) toast.error(r.message ?? "Couldn't delete the document.");
            })}
          />
          <SubmitButton pending={pending}>Save details</SubmitButton>
        </div>
      )}
    </form>
  );
}
