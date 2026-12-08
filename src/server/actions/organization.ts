"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser, requireOrgContext, requireUser } from "@/server/auth/session";
import { acceptInvite, createOrganizationForUser, inviteMember, organizationProfileSchema, revokeMember, updateOrganizationProfile } from "@/server/modules/organizations";
import { db } from "@/server/db/client";

export type FormState = { ok: boolean; message?: string; errors?: Record<string, string> };

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Record<string, string> = {};
  for (const i of issues) errors[String(i.path[0])] ??= i.message;
  return errors;
}

export async function createOrganizationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const existing = await db.organizationMember.count({ where: { userId: user.id, status: "ACTIVE" } });
  if (existing > 0) redirect("/app");
  const parsed = organizationProfileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error.issues) };
  await createOrganizationForUser(user.id, parsed.data);
  redirect("/app");
}

export async function updateOrganizationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireOrgContext("org:update");
  const parsed = organizationProfileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error.issues) };
  await updateOrganizationProfile(ctx, parsed.data);
  revalidatePath("/app", "layout");
  return { ok: true, message: "Company profile saved." };
}

export async function inviteMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireOrgContext("members:manage");
  try {
    await inviteMember(ctx, {
      email: String(formData.get("email") ?? ""),
      roleKey: String(formData.get("roleKey") ?? "") as "org.fleet_manager",
      grantBilling: formData.get("grantBilling") === "on",
    });
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) return { ok: false, errors: fieldErrors((err as { issues: { path: PropertyKey[]; message: string }[] }).issues) };
    return { ok: false, message: err instanceof Error ? err.message : "Could not send the invitation." };
  }
  revalidatePath("/app/settings/team");
  return { ok: true, message: "Invitation sent." };
}

export async function revokeMemberAction(memberId: string): Promise<FormState> {
  const ctx = await requireOrgContext("members:manage");
  try {
    await revokeMember(ctx, memberId);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not remove member." };
  }
  revalidatePath("/app/settings/team");
  return { ok: true, message: "Access removed." };
}

export async function acceptInviteAction(token: string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/invite/${encodeURIComponent(token)}`);
  try {
    await acceptInvite(user.id, user.email, token);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not accept the invitation." };
  }
  redirect("/app");
}
