"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/server/auth/session";
import { archiveAuditPrep, createAuditPrep, linkItemDocument, setItemOverride } from "@/server/modules/audit-prep";
import { formObject, toActionError, type ActionState } from "./_result";

export async function createAuditPrepAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("audit:prepare");
  let id: string;
  try {
    id = (await createAuditPrep(ctx, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/app/audit-center/${id}`);
}

export async function setItemOverrideAction(prepId: string, itemId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("audit:prepare");
  try {
    await setItemOverride(ctx, prepId, itemId, formObject(fd) as never);
    revalidatePath(`/app/audit-center/${prepId}`);
    return { ok: true, message: "Item updated." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function linkItemDocumentAction(prepId: string, itemId: string, documentId: string | null): Promise<ActionState> {
  const ctx = await requireOrgContext("audit:prepare");
  try {
    await linkItemDocument(ctx, prepId, itemId, documentId);
    revalidatePath(`/app/audit-center/${prepId}`);
    return { ok: true, message: documentId ? "Document linked." : "Link removed." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function archiveAuditPrepAction(prepId: string): Promise<ActionState> {
  const ctx = await requireOrgContext("audit:prepare");
  try {
    await archiveAuditPrep(ctx, prepId);
  } catch (err) {
    return toActionError(err);
  }
  redirect("/app/audit-center");
}
