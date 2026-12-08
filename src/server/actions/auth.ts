"use server";
import { z } from "zod";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { createOrganizationForUser } from "@/server/modules/organizations";
import { logger } from "@/lib/logger";

const TERMS_VERSION = "2026-12-08-draft";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid business email"),
  phone: z.string().trim().regex(/^[0-9+().\-\s]{7,20}$/, "Enter a valid phone number"),
  companyName: z.string().trim().min(2, "Enter your company name").max(120),
  usdotNumber: z.string().trim().regex(/^\d{0,8}$/, "USDOT numbers are digits only").optional(),
  password: z.string().min(10, "Use at least 10 characters").max(128),
  acceptTerms: z.literal("on", { message: "You must accept the terms to continue" }),
});

export type RegisterState = { ok: boolean; errors?: Record<string, string>; message?: string; email?: string };

export async function registerAccount(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { ok: false, errors };
  }
  const d = parsed.data;
  const h = await headers();
  let userId: string;
  try {
    const res = await auth.api.signUpEmail({
      body: { name: d.name, email: d.email, password: d.password, phone: d.phone, callbackURL: "/app" },
      headers: h,
    });
    userId = res.user.id;
  } catch (err) {
    if (err instanceof APIError) {
      // Avoid account enumeration: same message whether the email exists or not.
      if (err.status === "UNPROCESSABLE_ENTITY" || err.status === "BAD_REQUEST") {
        return { ok: true, email: d.email };
      }
      return { ok: false, message: err.message || "We couldn't create your account. Please try again." };
    }
    logger.error("register.failed", { err: String(err) });
    return { ok: false, message: "We couldn't create your account. Please try again." };
  }
  try {
    await createOrganizationForUser(userId, { name: d.companyName, usdotNumber: d.usdotNumber || undefined });
  } catch (err) {
    // The user can finish organization setup after verifying (onboarding page).
    logger.error("register.org_create_failed", { err: String(err) });
  }
  const meta = { ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, userAgent: h.get("user-agent") };
  await db.consentRecord.createMany({
    data: [
      { userId, type: "TERMS_OF_SERVICE", granted: true, documentVersion: TERMS_VERSION, ...meta },
      { userId, type: "PRIVACY_POLICY", granted: true, documentVersion: TERMS_VERSION, ...meta },
    ],
  });
  return { ok: true, email: d.email };
}
