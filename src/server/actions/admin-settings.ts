"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRequestMeta, requireStaff } from "@/server/auth/session";
import { SETTINGS, updateSetting, type SettingKey } from "@/server/settings";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { DEFAULT_EMAIL_TEMPLATES } from "@/server/notifications/default-templates";

export type SettingsFormState = { ok: boolean; message?: string };

export async function updateSettingAction(_prev: SettingsFormState, fd: FormData): Promise<SettingsFormState> {
  const staff = await requireStaff("admin:settings:manage");
  const key = String(fd.get("key") ?? "");
  if (!(key in SETTINGS)) return { ok: false, message: "Unknown setting." };
  let value: unknown;
  try {
    value = JSON.parse(String(fd.get("value") ?? ""));
  } catch {
    return { ok: false, message: "That isn't valid JSON." };
  }
  try {
    await updateSetting(staff, key as SettingKey, value, await getRequestMeta());
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: err.issues.slice(0, 3).map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ") };
    throw err;
  }
  revalidatePath("/admin/settings");
  return { ok: true, message: "Saved. Changes apply within about 30 seconds." };
}

const templateSchema = z.object({ key: z.string().refine((k) => k in DEFAULT_EMAIL_TEMPLATES, "Unknown template"), subject: z.string().trim().min(3).max(200), bodyText: z.string().trim().min(10).max(10_000) });

export async function updateEmailTemplateAction(_prev: SettingsFormState, fd: FormData): Promise<SettingsFormState> {
  const staff = await requireStaff("admin:content:manage");
  const parsed = templateSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid template" };
  const meta = await getRequestMeta();
  await db.$transaction(async (tx) => {
    const before = await tx.emailTemplate.findUnique({ where: { key: parsed.data.key } });
    await tx.emailTemplate.upsert({ where: { key: parsed.data.key }, update: { subject: parsed.data.subject, bodyText: parsed.data.bodyText }, create: parsed.data });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.email_template.update", targetType: "email_template", targetId: parsed.data.key, metadata: { previousSubject: before?.subject ?? null }, ...meta }, tx);
  });
  revalidatePath("/admin/email-templates");
  return { ok: true, message: "Template saved." };
}
