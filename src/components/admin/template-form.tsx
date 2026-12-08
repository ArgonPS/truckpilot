"use client";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { saveTemplateAction } from "@/server/actions/templates";

type T = { id: string; key: string; title: string; summary: string | null; description: string | null; category: string; status: string; sortOrder: number; body: string } | null;

const EXAMPLE = JSON.stringify({ intro: "", sections: [{ heading: "Details", fields: [{ label: "Name", lines: 1 }] }], signature: true }, null, 2);

export function TemplateForm({ template }: { template: T }) {
  const [state, action, pending] = useAction(saveTemplateAction.bind(null, template?.id ?? null));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="template-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="title" label="Title" defaultValue={template?.title} required error={e.title} />
        <TextField name="key" label="Key (URL)" defaultValue={template?.key} required error={e.key} hint="Lowercase letters, numbers and dashes" />
        <SelectField name="category" label="Category" defaultValue={template?.category ?? "GENERAL"} options={Object.entries(DOCUMENT_CATEGORY_LABELS)} />
        <SelectField name="status" label="Status" defaultValue={template?.status ?? "DRAFT"} options={[["DRAFT", "Draft"], ["IN_REVIEW", "In review"], ["PUBLISHED", "Published"], ["ARCHIVED", "Archived"]]} />
        <TextField name="sortOrder" label="Sort order" type="number" defaultValue={template?.sortOrder ?? 0} />
        <TextField name="summary" label="Summary" defaultValue={template?.summary ?? ""} error={e.summary} />
      </div>
      <TextAreaField name="description" label="Description" defaultValue={template?.description ?? ""} rows={3} />
      <TextAreaField name="body" label="Body (JSON)" defaultValue={template?.body ?? EXAMPLE} rows={18} className="font-mono" error={e.body}
        hint="intro, sections[] with heading and any of text, fields[{label, lines}], table{columns, rows}, checklist[]; signature true/false." />
      <SubmitButton pending={pending} className="w-fit">Save template</SubmitButton>
    </form>
  );
}
