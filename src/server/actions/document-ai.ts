"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { confirmAiSuggestion, dismissAiSuggestion, setAiDocumentAssist } from "@/server/modules/document-ai";
import { formObject, toActionError, type ActionState } from "./_result";

export async function confirmAiSuggestionAction(documentId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("documents:write");
  try {
    await confirmAiSuggestion(ctx, documentId, formObject(fd) as never);
    revalidatePath(`/app/documents/${documentId}`);
    return { ok: true, message: "Details saved." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function dismissAiSuggestionAction(documentId: string): Promise<ActionState> {
  const ctx = await requireOrgContext("documents:write");
  try {
    await dismissAiSuggestion(ctx, documentId);
    revalidatePath(`/app/documents/${documentId}`);
    return { ok: true, message: "Suggestion dismissed." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setAiDocumentAssistAction(enabled: boolean): Promise<ActionState> {
  const ctx = await requireOrgContext("org:update");
  try {
    await setAiDocumentAssist(ctx, enabled);
    revalidatePath("/app/settings/data");
    return { ok: true, message: enabled ? "Document suggestions turned on for new uploads." : "Document suggestions turned off." };
  } catch (err) {
    return toActionError(err);
  }
}
