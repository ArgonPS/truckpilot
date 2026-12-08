"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { dismissSetupChecklist } from "@/server/modules/setup";
import { toActionError, type ActionState } from "./_result";

export async function dismissSetupAction(dismissed: boolean): Promise<ActionState> {
  const ctx = await requireOrgContext("org:update");
  try {
    await dismissSetupChecklist(ctx, dismissed);
    revalidatePath("/app");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
