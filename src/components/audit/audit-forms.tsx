"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextField } from "@/components/app/fields";
import { DocumentUploader } from "@/components/documents/uploader";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { archiveAuditPrepAction, createAuditPrepAction, linkItemDocumentAction, setItemOverrideAction } from "@/server/actions/audit-prep";

export function NewAuditForm() {
  const [state, action, pending] = useAction(createAuditPrepAction);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end" data-testid="new-audit-form">
      <TextField name="title" label="Workspace name" defaultValue="New entrant safety audit" required error={state.errors?.title} />
      <TextField name="auditNoticeReceivedOn" label="Notice received (optional)" type="date" />
      <SubmitButton pending={pending}>Create workspace</SubmitButton>
    </form>
  );
}

type ItemProps = {
  prepId: string;
  item: { id: string; manualStatus: string | null; note: string | null; scope: string; subjectId: string | null; key: string; label: string };
  upload: { category: string; driverId?: string; vehicleId?: string; dqItemKey?: string } | null;
  linkable: { id: string; title: string }[] | null;
  linkedId: string | null;
};

export function AuditItemActions({ prepId, item, upload, linkable, linkedId }: ItemProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [state, action, saving] = useAction(setItemOverrideAction.bind(null, prepId, item.id));
  const link = (documentId: string | null) => start(async () => {
    const r = await linkItemDocumentAction(prepId, item.id, documentId);
    if (r.ok) toast.success(r.message); else toast.error(r.message);
    router.refresh();
  });
  return (
    <div className="grid gap-4 border-t pt-3">
      {upload && (
        <DocumentUploader compact label="Upload a document for this item"
          fixed={{ category: upload.category, driverId: upload.driverId, vehicleId: upload.vehicleId, dqItemKey: upload.dqItemKey, title: item.label }}
          onUploaded={(id) => link(id)} />
      )}
      {linkable && (
        <div className="grid gap-1.5">
          <label className="text-sm font-medium" htmlFor={`link-${item.id}`}>Or link a document you already uploaded</label>
          <div className="flex gap-2">
            <NativeSelect id={`link-${item.id}`} defaultValue={linkedId ?? ""} disabled={pending} onChange={(e) => link(e.target.value || null)} data-testid={`link-${item.key}`}>
              <option value="">No linked document</option>
              {linkable.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </NativeSelect>
          </div>
        </div>
      )}
      <form action={action} className="grid gap-3 sm:grid-cols-[200px_1fr_auto] sm:items-end" data-testid={`override-${item.key}`}>
        <SelectField name="manualStatus" label="Mark manually" defaultValue={item.manualStatus ?? ""}
          options={[["", "Use document status"], ["MET", "Kept elsewhere"], ["NOT_APPLICABLE", "Doesn't apply to us"]]} />
        <TextField name="note" label="Note" defaultValue={item.note ?? ""} placeholder="Where it's kept, or why it doesn't apply" error={state.errors?.note} />
        <SubmitButton variant="outline" pending={saving}>Save</SubmitButton>
      </form>
    </div>
  );
}

export function ArchiveAuditButton({ prepId }: { prepId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => {
      const r = await archiveAuditPrepAction(prepId);
      if (r && !r.ok) toast.error(r.message);
    })}>Archive workspace</Button>
  );
}
