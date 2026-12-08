"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/server/auth/session";
import { deleteDocument, updateDocumentMeta } from "@/server/modules/documents";
import { formObject, toActionError, type ActionState } from "./_result";

export async function updateDocumentAction(documentId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await updateDocumentMeta(ctx, documentId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/documents/${documentId}`);
  revalidatePath("/app/documents");
  return { ok: true, message: "Document details saved." };
}

export async function deleteDocumentAction(documentId: string): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await deleteDocument(ctx, documentId);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app/documents");
  redirect("/app/documents?deleted=1");
}
