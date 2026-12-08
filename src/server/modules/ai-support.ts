import "server-only";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, assertStaffPermission, type StaffContext, type TenantContext } from "@/server/auth/session";
import { assertEntitlement } from "@/server/modules/billing";
import { searchArticles, sourcesSchema } from "@/server/modules/knowledge";
import { createTicket } from "@/server/modules/support";
import { NotFoundError } from "@/server/modules/scope";
import { aiEnabled, getAi } from "@/server/providers/ai";
import { getSetting } from "@/server/settings";
import { logger } from "@/lib/logger";

export class AiSupportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

const FEATURE = "feature.ai_support";
const NO_ANSWER = "I couldn't find this in the help center, so I can't answer it reliably. You can send it to our support team below.";

export type AssistantReply = { id: string; answer: string; answerable: boolean; articles: { slug: string; title: string }[]; isTestData: boolean };

/**
 * Answers from published product articles and verified regulatory articles only. When retrieval finds
 * nothing, no model call is made. Every question is logged for quality review and rate limited per company.
 */
export async function askAssistant(ctx: TenantContext, rawQuestion: string): Promise<AssistantReply> {
  assertPermission(ctx, "support:use");
  await assertEntitlement(ctx.organizationId, FEATURE);
  const cfg = await getSetting("support.assistant");
  if (!cfg.enabled || !aiEnabled()) throw new AiSupportError("The help assistant isn't available right now. Search the help center or contact support.");
  const question = z.string().trim().min(5, "Ask a full question").max(1000).parse(rawQuestion);
  const since = new Date(Date.now() - 86_400_000);
  const used = await db.aiSupportMessage.count({ where: { organizationId: ctx.organizationId, createdAt: { gte: since } } });
  if (used >= cfg.dailyLimitPerOrg) throw new AiSupportError("Your company has reached today's limit for the help assistant. Search the help center or contact support.");

  const articles = await searchArticles(question, cfg.maxArticles);
  let answer = NO_ANSWER, answerable = false, ids: string[] = [], outcome = "no_articles", tokens = { in: 0, out: 0 }, isTestData = false;
  if (articles.length) {
    try {
      const r = await getAi().answerSupport({
        question,
        articles: articles.map((a) => ({ id: a.id, title: a.title, body: a.body.slice(0, 12000), kind: a.kind, sources: sourcesSchema.catch([]).parse(a.sources).map((s) => s.url) })),
      });
      answerable = r.data.answerable;
      answer = r.data.answerable ? r.data.answer : NO_ANSWER;
      ids = r.data.articleIds;
      outcome = r.data.answerable ? "answered" : "unanswered";
      tokens = { in: r.inputTokens, out: r.outputTokens };
      isTestData = r.isTestData;
    } catch (err) {
      logger.error("ai_support.failed", { err: err instanceof Error ? err.name : "unknown" });
      outcome = "error";
      answer = "The assistant couldn't answer right now. Search the help center or contact support.";
    }
  }
  const msg = await db.aiSupportMessage.create({ data: { organizationId: ctx.organizationId, userId: ctx.userId, question, answer, outcome, articleIds: ids, inputTokens: tokens.in, outputTokens: tokens.out } });
  const cited = articles.filter((a) => ids.includes(a.id));
  return { id: msg.id, answer, answerable, articles: (cited.length ? cited : answerable ? [] : articles.slice(0, 3)).map((a) => ({ slug: a.slug, title: a.title })), isTestData };
}

export async function rateAnswer(ctx: TenantContext, id: string, helpful: boolean) {
  assertPermission(ctx, "support:use");
  const m = await db.aiSupportMessage.findFirst({ where: { id, organizationId: ctx.organizationId, userId: ctx.userId } });
  if (!m) throw new NotFoundError("Answer");
  await db.aiSupportMessage.update({ where: { id }, data: { helpful } });
}

/** Turns an assistant conversation into a support ticket with the question and answer attached. */
export async function escalateToTicket(ctx: TenantContext, id: string) {
  const m = await db.aiSupportMessage.findFirst({ where: { id, organizationId: ctx.organizationId, userId: ctx.userId } });
  if (!m) throw new NotFoundError("Answer");
  if (m.ticketId) return m.ticketId;
  const t = await createTicket(ctx, { subject: m.question.slice(0, 150).padEnd(4, "."), category: "other", body: `${m.question}\n\n(Asked the help assistant first. Its reply: ${m.answer ?? "none"})`.slice(0, 5000) });
  await db.$transaction(async (tx) => {
    await tx.aiSupportMessage.update({ where: { id }, data: { ticketId: t.id } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "ai_support.escalated", targetType: "support_ticket", targetId: t.id }, tx);
  });
  return t.id;
}

export async function assistantStats(staff: StaffContext, days = 30) {
  assertStaffPermission(staff, "admin:content:manage");
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db.aiSupportMessage.groupBy({ by: ["outcome"], where: { createdAt: { gte: since } }, _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true } });
  const recentUnanswered = await db.aiSupportMessage.findMany({ where: { createdAt: { gte: since }, outcome: { in: ["unanswered", "no_articles"] } }, select: { question: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 25 });
  return { rows, recentUnanswered };
}
