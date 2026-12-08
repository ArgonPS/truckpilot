"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext, requireStaff } from "@/server/auth/session";
import { recordHelpful, saveArticle, verifyArticle } from "@/server/modules/knowledge";
import { askAssistant, escalateToTicket, rateAnswer, type AssistantReply } from "@/server/modules/ai-support";
import { checkRateLimit } from "@/lib/rate-limit";
import { formObject, toActionError, type ActionState } from "./_result";

export async function recordHelpfulAction(slug: string, helpful: boolean): Promise<ActionState> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(`kb-helpful:${ip}:${slug}`, 1, 86_400_000).allowed) return { ok: true, message: "Thanks for the feedback." };
  try {
    await recordHelpful(slug, helpful);
    return { ok: true, message: "Thanks for the feedback." };
  } catch (err) {
    return toActionError(err);
  }
}

export type AskState = ActionState & { reply?: AssistantReply; question?: string };

export async function askAssistantAction(_prev: AskState, fd: FormData): Promise<AskState> {
  const ctx = await requireOrgContext("support:use");
  const question = String(fd.get("question") ?? "");
  try {
    return { ok: true, reply: await askAssistant(ctx, question), question };
  } catch (err) {
    return { ...toActionError(err), question };
  }
}

export async function rateAnswerAction(id: string, helpful: boolean): Promise<ActionState> {
  const ctx = await requireOrgContext("support:use");
  try {
    await rateAnswer(ctx, id, helpful);
    return { ok: true, message: "Thanks for the feedback." };
  } catch (err) {
    return toActionError(err);
  }
}

export async function escalateAction(id: string): Promise<ActionState> {
  const ctx = await requireOrgContext("support:use");
  let ticketId: string;
  try {
    ticketId = await escalateToTicket(ctx, id);
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/app/help/${ticketId}`);
}

export async function saveArticleAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  let newId: string;
  try {
    newId = (await saveArticle(staff, id, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/admin/knowledge");
  revalidatePath("/help-center");
  if (!id) redirect(`/admin/knowledge/${newId}`);
  return { ok: true, message: "Article saved." };
}

export async function verifyArticleAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  try {
    await verifyArticle(staff, id, String(fd.get("reviewer") ?? ""));
    revalidatePath(`/admin/knowledge/${id}`);
    return { ok: true, message: "Verification recorded." };
  } catch (err) {
    return toActionError(err);
  }
}
