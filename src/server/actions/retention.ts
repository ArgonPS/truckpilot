"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { cancelOrgDeletion, requestOrgDeletion } from "@/server/modules/retention";
import { toActionError, type ActionState } from "./_result";

export async function requestOrgDeletionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("org:delete");
  try {
    const at = await requestOrgDeletion(ctx, String(fd.get("confirmName") ?? ""));
    revalidatePath("/app/settings/data");
    return { ok: true, message: `Deletion scheduled for ${at.toISOString().slice(0, 10)}. You can cancel until then.` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelOrgDeletionAction(): Promise<ActionState> {
  const ctx = await requireOrgContext("org:delete");
  try {
    await cancelOrgDeletion(ctx);
    revalidatePath("/app/settings/data");
    return { ok: true, message: "Deletion canceled." };
  } catch (err) {
    return toActionError(err);
  }
}
