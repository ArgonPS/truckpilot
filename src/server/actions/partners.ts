"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { recordLegalReview, rotatePostbackSecret, saveManualConversion, savePartner } from "@/server/modules/partners";
import { formObject, toActionError, type ActionState } from "./_result";

export async function savePartnerAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:partners:manage");
  let newId: string;
  try {
    newId = (await savePartner(staff, id, { ...formObject(fd), requiresLicensedReferral: fd.get("requiresLicensedReferral") === "on" } as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/admin/partners");
  if (!id) redirect(`/admin/partners/${newId}`);
  return { ok: true, message: "Partner saved." };
}

export async function recordLegalReviewAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:partners:manage");
  try {
    await recordLegalReview(staff, id, String(fd.get("reviewer") ?? ""));
    revalidatePath(`/admin/partners/${id}`);
    return { ok: true, message: "Legal review recorded." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function rotatePostbackSecretAction(id: string): Promise<ActionState & { secret?: string }> {
  const staff = await requireStaff("admin:partners:manage");
  try {
    const secret = await rotatePostbackSecret(staff, id);
    return { ok: true, message: "New secret created. Copy it now; it won't be shown again.", secret };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveManualConversionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:partners:manage");
  try {
    await saveManualConversion(staff, formObject(fd) as never);
    revalidatePath("/admin/partners/conversions");
    return { ok: true, message: "Conversion saved." };
  } catch (err) {
    return toActionError(err);
  }
}
