"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { normalizeFactInput } from "@/lib/compliance/facts";
import { syncTasksQuietly } from "@/server/compliance/engine";
import { markNotificationsRead, setReminderEmailPreference } from "@/server/modules/reminders";
import { formObject, toActionError, type ActionState } from "./_result";

/** Customer-confirmed operating facts. "Not sure" removes the fact so it stays unknown. */
export async function saveComplianceProfileAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("org:update");
  try {
    const facts = normalizeFactInput(formObject(fd));
    await db.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: ctx.organizationId }, data: { complianceFacts: facts, complianceFactsUpdatedAt: new Date() } });
      await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "org.compliance_profile.update", targetType: "organization", targetId: ctx.organizationId, metadata: { keys: Object.keys(facts) } }, tx);
    });
    await syncTasksQuietly(ctx.organizationId);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: "Compliance profile saved. Your task list has been updated." };
}

export async function setReminderEmailsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  await setReminderEmailPreference(ctx, fd.get("enabled") === "on");
  revalidatePath("/app/settings/notifications");
  return { ok: true, message: "Preferences saved." };
}

export async function markNotificationsReadAction(): Promise<void> {
  const ctx = await requireOrgContext();
  await markNotificationsRead(ctx);
  revalidatePath("/app", "layout");
}
