import "server-only";
import { ZodError } from "zod";
import { AuthorizationError } from "@/server/auth/session";
import { EntitlementError } from "@/server/modules/billing";
import { logger } from "@/lib/logger";

export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string>; id?: string };

const KNOWN = new Set(["NotFoundError", "TaskError", "UploadError", "FleetLimitError", "DuplicateVinError", "RuleWorkflowError", "NotDownloadableError", "SupportError", "AcademyError", "AuditPrepError", "TemplateError", "PartnerError", "AiError", "RetentionError", "TeamError", "ImportError", "KnowledgeError"]);

/** Maps domain errors to a form result; unexpected errors are logged and shown generically. */
export function toActionError(err: unknown): ActionState {
  if (err instanceof ZodError) {
    const errors: Record<string, string> = {};
    for (const i of err.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, errors, message: "Please check the highlighted fields." };
  }
  if (err instanceof EntitlementError || err instanceof AuthorizationError) return { ok: false, message: err.message };
  if (err instanceof Error && KNOWN.has(err.name)) return { ok: false, message: err.message };
  // Next.js control-flow errors (redirect, notFound, forbidden) must propagate.
  if (err && typeof err === "object" && "digest" in err) throw err;
  logger.error("action.failed", { err: String(err) });
  return { ok: false, message: "Something went wrong. Please try again." };
}

export const formObject = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
