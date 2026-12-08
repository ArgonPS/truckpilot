"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { approveVersion, createRuleVersion, setRuleActive, submitVersionForReview } from "@/server/modules/rules-admin";
import { formObject, toActionError, type ActionState } from "./_result";

export async function createRuleVersionAction(ruleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:rules:manage");
  try {
    await createRuleVersion(staff, ruleId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/rules/${ruleId}`);
  redirect(`/admin/rules/${ruleId}?saved=1`);
}

export async function submitRuleVersionAction(ruleId: string, versionId: string): Promise<ActionState> {
  const staff = await requireStaff("admin:rules:manage");
  try {
    await submitVersionForReview(staff, versionId);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/rules/${ruleId}`);
  return { ok: true, message: "Submitted for professional review." };
}

export async function approveRuleVersionAction(ruleId: string, versionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:rules:manage");
  try {
    await approveVersion(staff, versionId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/rules/${ruleId}`);
  revalidatePath("/admin/rules");
  return { ok: true, message: "Approval recorded. The rule is still inactive until activated." };
}

export async function setRuleActiveAction(ruleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:rules:manage");
  try {
    await setRuleActive(staff, ruleId, fd.get("active") === "true", String(fd.get("confirmKey") ?? ""));
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/rules/${ruleId}`);
  revalidatePath("/admin/rules");
  return { ok: true, message: "Rule status updated." };
}
