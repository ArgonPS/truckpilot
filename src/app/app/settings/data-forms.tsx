"use client";
import { useTransition } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { setAiDocumentAssistAction } from "@/server/actions/document-ai";
import { cancelOrgDeletionAction, requestOrgDeletionAction } from "@/server/actions/retention";

export function AiToggle({ enabled }: { enabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button variant={enabled ? "outline" : "default"} disabled={pending} data-testid="ai-toggle" onClick={() => start(async () => {
      const r = await setAiDocumentAssistAction(!enabled);
      if (r.ok) toast.success(r.message); else toast.error(r.message);
    })}>{enabled ? "Turn off suggestions" : "Turn on suggestions"}</Button>
  );
}

export function DeletionRequestForm({ companyName }: { companyName: string }) {
  const [state, action, pending] = useAction(requestOrgDeletionAction);
  return (
    <form action={action} className="grid gap-3 sm:max-w-md" data-testid="deletion-form">
      <TextField name="confirmName" label={`Type "${companyName}" to confirm`} required autoComplete="off" error={state.errors?.confirmName} />
      <SubmitButton pending={pending} variant="destructive" className="w-fit">Schedule deletion</SubmitButton>
    </form>
  );
}

export function CancelDeletionButton() {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} data-testid="cancel-deletion" onClick={() => start(async () => {
      const r = await cancelOrgDeletionAction();
      if (r.ok) toast.success(r.message); else toast.error(r.message);
    })}>Cancel deletion</Button>
  );
}
