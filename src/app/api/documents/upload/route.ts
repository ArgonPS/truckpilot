import { after, NextResponse, type NextRequest } from "next/server";
import { processDocumentAi } from "@/server/modules/document-ai";
import { getTenantContext, getCurrentUser, AuthorizationError } from "@/server/auth/session";
import { uploadDocument, UploadError } from "@/server/modules/documents";
import { EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { MAX_UPLOAD_BYTES } from "@/lib/file-types";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { ZodError } from "zod";

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

/** Multipart upload (one file). The file type is detected from its bytes; size is capped at 25 MB. */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.emailVerified) return err(401, "unauthorized", "Sign in to upload documents.");
  const ctx = await getTenantContext();
  if (!ctx) return err(403, "no_organization", "Set up your company first.");
  if (!checkRateLimit(`upload:${ctx.userId}`, 60, 60_000).allowed) return err(429, "rate_limited", "Too many uploads. Wait a minute and try again.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return err(413, "too_large", "Files can be up to 25 MB.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err(400, "bad_request", "The upload couldn't be read. Try again.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return err(400, "no_file", "Choose a file to upload.");
  if (file.size > MAX_UPLOAD_BYTES) return err(413, "too_large", "Files can be up to 25 MB.");
  const s = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };
  try {
    const r = await uploadDocument(ctx, {
      bytes: Buffer.from(await file.arrayBuffer()), fileName: file.name,
      meta: { title: s("title") || file.name.replace(/\.[^.]+$/, ""), category: (s("category") ?? "GENERAL") as "GENERAL", description: s("description"), expiresOn: s("expiresOn"), driverId: s("driverId"), vehicleId: s("vehicleId"), dqItemKey: s("dqItemKey") },
      documentId: s("documentId") || null, taskId: s("taskId") || null,
    });
    // Suggestions run after the response so uploads stay fast; the cron job picks up anything missed.
    if (r.scanStatus === "CLEAN") after(() => processDocumentAi({ documentId: r.documentId, limit: 1 }).catch(() => undefined));
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return err(422, "invalid_file", e.message);
    if (e instanceof EntitlementError) return err(402, "not_entitled", e.message);
    if (e instanceof AuthorizationError) return err(403, "forbidden", e.message);
    if (e instanceof NotFoundError) return err(404, "not_found", e.message);
    if (e instanceof ZodError) return err(422, "invalid", e.issues[0]?.message ?? "Check the form.");
    logger.error("documents.upload_failed", { err: String(e) });
    return err(500, "upload_failed", "The upload failed. Try again.");
  }
}
