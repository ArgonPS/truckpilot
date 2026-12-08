"use server";
import { z } from "zod";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { createOrganizationForUser } from "@/server/modules/organizations";
import { linkOnboardingToOrganization } from "@/server/modules/onboarding";
import { readOnboardingSessionKey } from "@/server/modules/onboarding-session";
import { persistAttribution, readRequestAttribution, recordFunnelEvent } from "@/server/modules/funnel";
import { writeAuditLog } from "@/server/audit/log";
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
  plan: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional().or(z.literal("")),
  interval: z.enum(["month", "year"]).optional().or(z.literal("")),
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
      // After verifying, people who picked a plan land on billing to finish checkout.
      body: { name: d.name, email: d.email, password: d.password, phone: d.phone, callbackURL: d.plan ? `/app/billing?plan=${d.plan}${d.interval ? `&interval=${d.interval}` : ""}` : "/app" },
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
  let organizationId: string | null = null;
  try {
    // One live organization per USDOT number: if it's already claimed, create the company without it
    // and let support verify ownership (never attach someone to another company's account).
    const usdot = d.usdotNumber || undefined;
    const claimed = usdot ? await db.organization.findFirst({ where: { usdotNumber: usdot, deletedAt: null }, select: { id: true } }) : null;
    const org = await createOrganizationForUser(userId, { name: d.companyName, usdotNumber: claimed ? undefined : usdot });
    organizationId = org.id;
    if (claimed) {
      await writeAuditLog({ actorId: userId, organizationId: org.id, action: "org.usdot_already_claimed", targetType: "organization", targetId: org.id, metadata: { usdotNumber: usdot ?? null } });
    }
  } catch (err) {
    // The user can finish organization setup after verifying (onboarding page).
    logger.error("register.org_create_failed", { err: String(err) });
  }
  const sessionKey = await readOnboardingSessionKey();
  if (sessionKey && organizationId) {
    try {
      await linkOnboardingToOrganization(sessionKey, userId, organizationId);
    } catch (err) {
      logger.error("register.onboarding_link_failed", { err: String(err) });
    }
  }
  try {
    const attr = await readRequestAttribution();
    await persistAttribution({ organizationId, userId }, attr);
    await recordFunnelEvent({ name: "registration", dedupeKey: `registration:${userId}`, visitorKey: attr.visitorKey, sessionKey, userId, organizationId, properties: { plan: d.plan || null, fromAssessment: Boolean(sessionKey) } });
  } catch (err) {
    logger.warn("register.attribution_failed", { err: String(err) });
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
