import "server-only";
import { db } from "@/server/db/client";
import { getEmailProvider } from "@/server/providers/email";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";
import { DEFAULT_EMAIL_TEMPLATES } from "./default-templates";

export type TemplateKey = keyof typeof DEFAULT_EMAIL_TEMPLATES;

/** Replaces {{var}} placeholders. Values are stripped of control characters; unknown vars render empty. */
export function renderTemplate(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => {
    const v = vars[k];
    return v === null || v === undefined ? "" : String(v).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
  });
}

/** Only links to our own app origin are allowed in templated emails (no open redirects / phishing). */
export function assertSafeLinks(vars: Record<string, unknown>) {
  const origin = new URL(brand.url).origin;
  for (const [k, v] of Object.entries(vars)) {
    if (!/url$/i.test(k) || typeof v !== "string" || !v) continue;
    const u = new URL(v);
    if (u.origin !== origin) throw new Error(`Email link ${k} must point to ${origin}`);
  }
}

export async function sendTemplatedEmail(
  key: TemplateKey,
  to: string,
  vars: Record<string, string | number | null | undefined>,
  opts: { idempotencyKey?: string; allowExternalLinks?: boolean } = {},
) {
  if (!opts.allowExternalLinks) assertSafeLinks(vars);
  const fallback = DEFAULT_EMAIL_TEMPLATES[key];
  let subject = fallback.subject;
  let bodyText = fallback.bodyText;
  try {
    const row = await db.emailTemplate.findUnique({ where: { key } });
    if (row) {
      subject = row.subject;
      bodyText = row.bodyText;
    }
  } catch (err) {
    logger.warn("email.template_load_failed", { key, err: String(err) });
  }
  return getEmailProvider().send({ to, subject: renderTemplate(subject, vars), text: renderTemplate(bodyText, vars), idempotencyKey: opts.idempotencyKey });
}
