import "server-only";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, type TenantContext } from "@/server/auth/session";
import { getEntitlements } from "@/server/modules/billing";
import { getDocument, updateDocumentMeta } from "@/server/modules/documents";
import { assertCanWrite } from "@/server/modules/scope";
import { AI_MAX_BYTES, AI_MIME_TYPES, aiEnabled, documentSuggestionSchema, getAi } from "@/server/providers/ai";
import { getStorage } from "@/server/providers/storage";
import { logger } from "@/lib/logger";

export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

const FEATURE = "feature.ai_documents";

/** Stored in documents.extracted_data. Nothing here is applied until a person confirms it. */
export const storedSuggestionSchema = z.object({ suggestion: documentSuggestionSchema, model: z.string(), isTestData: z.boolean(), generatedAt: z.string() });
export type StoredSuggestion = z.infer<typeof storedSuggestionSchema>;

export function readSuggestion(extracted: unknown): StoredSuggestion | null {
  const r = storedSuggestionSchema.safeParse(extracted);
  return r.success ? r.data : null;
}

/** Whether new uploads for this organization should be queued for suggestions. */
export async function shouldQueueAi(orgId: string) {
  if (!aiEnabled()) return false;
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { aiDocumentAssist: true } });
  if (!org?.aiDocumentAssist) return false;
  return (await getEntitlements(orgId)).features.has(FEATURE);
}

const isoDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);

/** Cron/after-upload worker. Only CLEAN files within the size cap are sent to the AI provider. */
export async function processDocumentAi(opts: { documentId?: string; limit?: number } = {}) {
  const docs = await db.document.findMany({
    where: { aiStatus: "PENDING", status: "ACTIVE", deletedAt: null, ...(opts.documentId ? { id: opts.documentId } : {}), currentVersion: { scanStatus: "CLEAN" } },
    select: { id: true, organizationId: true, currentVersion: { select: { storageKey: true, mimeType: true, sizeBytes: true, fileName: true } } },
    orderBy: { createdAt: "asc" },
    take: opts.limit ?? 20,
  });
  let ready = 0, skipped = 0, failed = 0;
  for (const d of docs) {
    const v = d.currentVersion!;
    const skip = async (reason: string) => {
      skipped++;
      await db.document.updateMany({ where: { id: d.id, aiStatus: "PENDING" }, data: { aiStatus: "SKIPPED", aiProcessedAt: new Date(), extractedData: { skippedReason: reason } } });
    };
    if (!(await shouldQueueAi(d.organizationId))) { await skip("not_enabled"); continue; }
    if (!AI_MIME_TYPES.has(v.mimeType)) { await skip("unsupported_type"); continue; }
    if (v.sizeBytes > AI_MAX_BYTES) { await skip("too_large"); continue; }
    try {
      const bytes = await getStorage().get(v.storageKey);
      const r = await getAi().classifyDocument({ bytes, mimeType: v.mimeType, fileName: v.fileName });
      const suggestion = { ...r.data, title: r.data.title.slice(0, 160), expiresOn: isoDate(r.data.expiresOn), issuedOn: isoDate(r.data.issuedOn), note: r.data.note.slice(0, 300) };
      const stored: StoredSuggestion = { suggestion, model: r.model, isTestData: r.isTestData, generatedAt: new Date().toISOString() };
      await db.$transaction(async (tx) => {
        const u = await tx.document.updateMany({ where: { id: d.id, aiStatus: "PENDING" }, data: { aiStatus: "READY", aiProcessedAt: new Date(), extractedData: stored } });
        if (u.count) await writeAuditLog({ organizationId: d.organizationId, action: "document.ai_suggestion", targetType: "document", targetId: d.id, metadata: { model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens } }, tx);
      });
      ready++;
    } catch (err) {
      failed++;
      logger.error("document_ai.failed", { documentId: d.id, err: err instanceof Error ? err.name : "unknown" });
      await db.document.updateMany({ where: { id: d.id, aiStatus: "PENDING" }, data: { aiStatus: "FAILED", aiProcessedAt: new Date() } });
    }
  }
  return { checked: docs.length, ready, skipped, failed };
}

const confirmSchema = z.object({ category: z.string(), title: z.string(), expiresOn: z.string().optional() });

/** The person reviews (and may edit) the suggestion; only then is the document updated. */
export async function confirmAiSuggestion(ctx: TenantContext, documentId: string, input: z.input<typeof confirmSchema>) {
  await assertCanWrite(ctx, "documents:write", FEATURE);
  const doc = await getDocument(ctx, documentId);
  if (doc.aiStatus !== "READY") throw new AiError("There is no suggestion to confirm for this document.");
  const data = confirmSchema.parse(input);
  await updateDocumentMeta(ctx, doc.id, {
    title: data.title, category: data.category as "GENERAL", expiresOn: data.expiresOn ?? "", description: doc.description ?? undefined,
    driverId: doc.driverId ?? "", vehicleId: doc.vehicleId ?? "", dqItemKey: doc.dqItemKey ?? "",
  });
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: doc.id }, data: { aiStatus: "CONFIRMED", extractionConfirmedAt: new Date() } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "document.ai_confirmed", targetType: "document", targetId: doc.id }, tx);
  });
}

export async function dismissAiSuggestion(ctx: TenantContext, documentId: string) {
  assertPermission(ctx, "documents:write");
  const doc = await getDocument(ctx, documentId);
  if (doc.aiStatus !== "READY") throw new AiError("There is no suggestion to dismiss.");
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: doc.id }, data: { aiStatus: "DISMISSED" } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "document.ai_dismissed", targetType: "document", targetId: doc.id }, tx);
  });
}

/** Owner opt-in. Off by default: no document is sent to the AI provider until this is turned on. */
export async function setAiDocumentAssist(ctx: TenantContext, enabled: boolean) {
  assertPermission(ctx, "org:update");
  if (enabled) await assertCanWrite(ctx, "org:update", FEATURE);
  await db.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.organizationId }, data: { aiDocumentAssist: enabled } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: enabled ? "org.ai_document_assist.enable" : "org.ai_document_assist.disable", targetType: "organization", targetId: ctx.organizationId }, tx);
  });
}
