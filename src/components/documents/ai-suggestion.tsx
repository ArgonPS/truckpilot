"use client";
import { useTransition } from "react";
import { SparklesIcon } from "lucide-react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextField } from "@/components/app/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { confirmAiSuggestionAction, dismissAiSuggestionAction } from "@/server/actions/document-ai";

type S = { category: string; title: string; expiresOn: string | null; issuedOn: string | null; confidence: string; note: string };

/** Shows the AI suggestion pre-filled in an editable form. Nothing changes until the person saves it. */
export function AiSuggestionCard({ documentId, s, isTestData, canEdit }: { documentId: string; s: S; isTestData: boolean; canEdit: boolean }) {
  const [state, action, pending] = useAction(confirmAiSuggestionAction.bind(null, documentId));
  const [dismissing, start] = useTransition();
  return (
    <div className="grid gap-3 rounded-xl border border-accent/40 bg-accent-soft/40 p-4" data-testid="ai-suggestion">
      <div className="flex flex-wrap items-center gap-2">
        <SparklesIcon className="size-4 text-accent" aria-hidden />
        <p className="text-sm font-semibold">Suggested details</p>
        <Badge variant="outline">{s.confidence} confidence</Badge>
        {isTestData && <Badge variant="test">Test data</Badge>}
      </div>
      <p className="text-xs text-muted-foreground">Generated automatically from the file. Check each value against the document before saving. {s.note}</p>
      {canEdit ? (
        <form action={action} className="grid gap-3">
          <TextField name="title" label="Title" defaultValue={s.title} required error={state.errors?.title} />
          <SelectField name="category" label="Category" defaultValue={s.category} options={Object.entries(DOCUMENT_CATEGORY_LABELS)} />
          <TextField name="expiresOn" label="Expiration date" type="date" defaultValue={s.expiresOn ?? ""} hint={s.expiresOn ? "Read from the document. Confirm it matches." : "No expiration date was found."} error={state.errors?.expiresOn} />
          <div className="flex gap-2">
            <SubmitButton pending={pending} data-testid="ai-confirm">Confirm and save</SubmitButton>
            <Button type="button" variant="ghost" disabled={dismissing} onClick={() => start(async () => {
              const r = await dismissAiSuggestionAction(documentId);
              if (r.ok) toast.success(r.message); else toast.error(r.message);
            })}>Dismiss</Button>
          </div>
        </form>
      ) : (
        <p className="text-sm">{DOCUMENT_CATEGORY_LABELS[s.category]} · {s.title}{s.expiresOn ? ` · expires ${s.expiresOn}` : ""}</p>
      )}
    </div>
  );
}
