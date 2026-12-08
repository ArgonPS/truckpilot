import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { lookupCarrier, normalizeUsdot, type ChainLookupResult } from "@/server/modules/carriers";
import { buildAssessmentResult, rulesetFingerprint, type AssessmentResult } from "@/server/modules/assessment";
import { recordFunnelEvent } from "@/server/modules/funnel";
import { getSetting } from "@/server/settings";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { writeAuditLog } from "@/server/audit/log";
import { PROVIDER_LABELS, type CarrierRecord } from "@/server/providers/fmcsa";
import { unavailableFields } from "@/server/providers/fmcsa/types";
import { answersSchema, pruneHidden, type PartialAnswers } from "@/lib/questionnaire";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";

/**
 * Anonymous assessment funnel. Progress is keyed by a random session key held in an httpOnly cookie,
 * so visitors can leave and come back on the same device without an account.
 */
export const ONBOARDING_TTL_DAYS = 30;
export const RECOVERY_CONSENT_VERSION = "onboarding-reminder-v1";

export function newSessionKey() {
  return randomBytes(24).toString("base64url");
}
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export async function getOnboarding(sessionKey: string) {
  return db.onboardingResponse.findFirst({
    where: { sessionKey, createdAt: { gte: new Date(Date.now() - ONBOARDING_TTL_DAYS * 86_400_000) } },
    orderBy: { updatedAt: "desc" },
  });
}

export async function saveOnboardingProgress(
  sessionKey: string,
  input: { answers: PartialAnswers; step: string; visitorKey?: string | null },
) {
  const existing = await getOnboarding(sessionKey);
  const merged = pruneHidden({ ...((existing?.answers as PartialAnswers | undefined) ?? {}), ...input.answers });
  const usdot = merged.usdotNumber ? normalizeUsdot(merged.usdotNumber) : null;
  if (existing && !existing.completedAt) {
    return db.onboardingResponse.update({
      where: { id: existing.id },
      data: { answers: merged as Prisma.InputJsonValue, step: input.step, usdotNumber: usdot, lastActivityAt: new Date() },
    });
  }
  const created = await db.onboardingResponse.create({
    data: { sessionKey, visitorKey: input.visitorKey ?? null, answers: merged as Prisma.InputJsonValue, step: input.step, usdotNumber: usdot },
  });
  await recordFunnelEvent({ name: "assessment_started", dedupeKey: `assessment_started:${created.id}`, sessionKey, visitorKey: input.visitorKey });
  return created;
}

/** Looks up a USDOT number for the funnel and remembers which snapshot the visitor saw. */
export async function lookupForOnboarding(sessionKey: string, usdotInput: string, visitorKey?: string | null): Promise<ChainLookupResult> {
  const usdot = normalizeUsdot(usdotInput);
  const result = await lookupCarrier(usdotInput);
  const response = await saveOnboardingProgress(sessionKey, { answers: { usdotNumber: usdot, hasUsdot: "yes" }, step: "company", visitorKey });
  let snapshotId: string | null = null;
  if (result.status === "found" && usdot) {
    const snap = await db.carrierDataSnapshot.findFirst({ where: { usdotNumber: usdot, provider: result.source }, orderBy: { retrievedAt: "desc" }, select: { id: true } });
    snapshotId = snap?.id ?? null;
  }
  await db.onboardingResponse.update({ where: { id: response.id }, data: { carrierSnapshotId: snapshotId, carrierConfirmedAt: null } });
  return result;
}

export async function confirmOnboardingCarrier(sessionKey: string, confirmed: boolean) {
  const r = await getOnboarding(sessionKey);
  if (!r || r.completedAt) return null;
  return db.onboardingResponse.update({
    where: { id: r.id },
    data: confirmed ? { carrierConfirmedAt: new Date() } : { carrierConfirmedAt: null, carrierSnapshotId: null },
  });
}

export async function setRecoveryConsent(
  sessionKey: string,
  email: string | null,
  meta: { ipAddress?: string | null; userAgent?: string | null; visitorKey?: string | null } = {},
) {
  const r = await getOnboarding(sessionKey);
  if (!r) return { ok: false as const };
  if (!email) {
    await db.onboardingResponse.update({ where: { id: r.id }, data: { recoveryEmail: null, recoveryConsentAt: null, recoveryTokenHash: null } });
    return { ok: true as const };
  }
  const token = randomBytes(24).toString("base64url");
  await db.$transaction([
    db.onboardingResponse.update({ where: { id: r.id }, data: { recoveryEmail: email.toLowerCase(), recoveryConsentAt: new Date(), recoveryTokenHash: sha256(token) } }),
    db.consentRecord.create({ data: { visitorKey: meta.visitorKey ?? null, type: "MARKETING_EMAIL", granted: true, documentVersion: RECOVERY_CONSENT_VERSION, ipAddress: meta.ipAddress ?? null, userAgent: meta.userAgent ?? null } }),
  ]);
  return { ok: true as const };
}

/** HMAC access token so an emailed results link works on another device. */
export function assessmentAccessToken(assessmentId: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`assessment:${assessmentId}`).digest("base64url").slice(0, 32);
}
export function verifyAssessmentToken(assessmentId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const a = Buffer.from(assessmentAccessToken(assessmentId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function carrierForResponse(r: { carrierSnapshotId: string | null; carrierConfirmedAt: Date | null }) {
  if (!r.carrierSnapshotId || !r.carrierConfirmedAt) return null;
  const snap = await db.carrierDataSnapshot.findUnique({ where: { id: r.carrierSnapshotId } });
  if (!snap) return null;
  if (snap.isTestData && process.env.NODE_ENV === "production") return null;
  const record = snap.normalized as unknown as CarrierRecord;
  return {
    record, source: snap.provider, sourceLabel: PROVIDER_LABELS[snap.provider] ?? snap.provider,
    retrievedAt: snap.retrievedAt.toISOString(), isTestData: snap.isTestData, unavailableFields: unavailableFields(record),
  };
}

export class OnboardingIncompleteError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("Some answers are missing");
  }
}

/** Validates the answers, builds the assessment and stores it. Idempotent per onboarding response. */
export async function completeAssessment(sessionKey: string, meta: { visitorKey?: string | null } = {}) {
  const r = await getOnboarding(sessionKey);
  if (!r) throw new OnboardingIncompleteError({ form: "Your session expired. Please start again." });
  if (r.completedAt) {
    const done = await db.complianceAssessment.findFirst({ where: { onboardingResponseId: r.id }, orderBy: { createdAt: "desc" } });
    if (done) return done;
  }
  const parsed = answersSchema.safeParse(pruneHidden(r.answers as PartialAnswers));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    throw new OnboardingIncompleteError(errors);
  }
  const [topics, planRules, categories, plans, services, carrier] = await Promise.all([
    getSetting("assessment.topic_map"),
    getSetting("assessment.plan_suggestion"),
    db.complianceCategory.findMany({ select: { key: true, name: true } }),
    db.subscriptionPlan.findMany({ select: { key: true, name: true, isPurchasable: true, isVisible: true }, orderBy: { sortOrder: "asc" } }),
    db.service.findMany({ select: { slug: true, name: true, availability: true, priceCents: true }, orderBy: { sortOrder: "asc" } }),
    carrierForResponse(r),
  ]);
  const result = buildAssessmentResult({ answers: parsed.data, carrier, topics, categories, plans, planRules, services });
  const assessment = await db.$transaction(async (tx) => {
    const a = await tx.complianceAssessment.create({
      data: {
        onboardingResponseId: r.id, organizationId: r.organizationId, usdotNumber: parsed.data.usdotNumber,
        result: result as unknown as Prisma.InputJsonValue, rulesetFingerprint: rulesetFingerprint(topics, planRules), suggestedPlanKey: result.suggestedPlan?.key ?? null,
      },
    });
    await tx.onboardingResponse.update({ where: { id: r.id }, data: { completedAt: new Date(), step: "completed", lastActivityAt: new Date() } });
    await recordFunnelEvent(
      { name: "assessment_completed", dedupeKey: `assessment_completed:${r.id}`, sessionKey, visitorKey: meta.visitorKey ?? r.visitorKey, properties: { suggestedPlan: result.suggestedPlan?.key ?? null, publicRecordFound: result.publicRecord.found } },
      tx,
    );
    return a;
  });
  if (r.recoveryEmail && r.recoveryConsentAt) {
    try {
      await sendTemplatedEmail("assessment_completed", r.recoveryEmail, {
        companyName: parsed.data.companyName,
        resultsUrl: `${brand.url}/assessment/results/${assessment.id}?t=${assessmentAccessToken(assessment.id)}`,
      }, { idempotencyKey: `assessment_completed:${assessment.id}` });
    } catch (err) {
      logger.warn("onboarding.results_email_failed", { err: String(err) });
    }
  }
  return assessment;
}

/** Access: the same browser session, a valid emailed token, or a member of the owning organization. */
export async function getAssessmentForViewer(id: string, viewer: { sessionKey?: string | null; token?: string | null; organizationIds?: string[] }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const a = await db.complianceAssessment.findUnique({ where: { id }, include: { onboardingResponse: { select: { sessionKey: true, answers: true } } } });
  if (!a) return null;
  const allowed =
    (viewer.sessionKey && a.onboardingResponse?.sessionKey === viewer.sessionKey) ||
    verifyAssessmentToken(a.id, viewer.token) ||
    (a.organizationId && viewer.organizationIds?.includes(a.organizationId));
  if (!allowed) return null;
  return { ...a, result: a.result as unknown as AssessmentResult };
}

/**
 * Links a completed (or in-progress) assessment to a newly registered organization and pre-fills the
 * company profile. Public-record values are labelled PUBLIC_RECORD; answers are CUSTOMER_PROVIDED.
 * Existing customer-confirmed values are never overwritten.
 */
export async function linkOnboardingToOrganization(sessionKey: string, userId: string, organizationId: string) {
  const r = await getOnboarding(sessionKey);
  if (!r || (r.organizationId && r.organizationId !== organizationId)) return null;
  const answers = r.answers as PartialAnswers;
  const carrier = await carrierForResponse(r);
  const rec = carrier?.record;
  return db.$transaction(async (tx) => {
    await tx.onboardingResponse.update({ where: { id: r.id }, data: { organizationId, userId } });
    await tx.complianceAssessment.updateMany({ where: { onboardingResponseId: r.id, organizationId: null }, data: { organizationId } });
    const existing = await tx.carrierProfile.findUnique({ where: { organizationId } });
    const provenance: Record<string, string> = { ...((existing?.fieldProvenance as Record<string, string> | undefined) ?? {}) };
    const data: Prisma.CarrierProfileUncheckedCreateInput = { organizationId };
    const set = <K extends keyof Prisma.CarrierProfileUncheckedCreateInput>(k: K, v: Prisma.CarrierProfileUncheckedCreateInput[K] | null | undefined, src: "PUBLIC_RECORD" | "CUSTOMER_PROVIDED") => {
      if (v === null || v === undefined) return;
      if (existing && provenance[k as string] === "CUSTOMER_PROVIDED" && existing.customerConfirmedAt) return; // never silently overwrite
      data[k] = v;
      provenance[k as string] = src;
    };
    if (rec) {
      set("usdotNumber", rec.usdotNumber, "PUBLIC_RECORD");
      set("legalName", rec.legalName, "PUBLIC_RECORD");
      set("dbaName", rec.dbaName, "PUBLIC_RECORD");
      set("mcNumber", rec.mcNumber, "PUBLIC_RECORD");
      set("operatingAuthorityStatus", rec.operatingAuthorityStatus, "PUBLIC_RECORD");
      set("safetyRating", rec.safetyRating, "PUBLIC_RECORD");
      if (rec.physicalAddress) set("physicalAddress", rec.physicalAddress as unknown as Prisma.InputJsonValue, "PUBLIC_RECORD");
      if (rec.cargoCarried) set("cargoTypes", rec.cargoCarried, "PUBLIC_RECORD");
    } else if (answers.usdotNumber) {
      set("usdotNumber", answers.usdotNumber, "CUSTOMER_PROVIDED");
    }
    // The customer's own counts and operation answers are what they told us; keep them as such.
    if (typeof answers.powerUnits === "number") set("powerUnits", answers.powerUnits, "CUSTOMER_PROVIDED");
    if (typeof answers.drivers === "number") set("driverCount", answers.drivers, "CUSTOMER_PROVIDED");
    if (answers.operationScope && answers.operationScope !== "unsure") {
      const intra = answers.hazmat === "yes" ? "INTRASTATE_HAZMAT" : answers.hazmat === "no" ? "INTRASTATE_NON_HAZMAT" : "UNKNOWN";
      set("carrierOperation", answers.operationScope === "intrastate" ? intra : "INTERSTATE", "CUSTOMER_PROVIDED");
    }
    if (answers.hazmat && answers.hazmat !== "unsure") set("hazmat", answers.hazmat === "yes", "CUSTOMER_PROVIDED");
    const common = {
      ...data, fieldProvenance: provenance as Prisma.InputJsonValue,
      lastSyncedAt: carrier ? new Date(carrier.retrievedAt) : undefined, lastSyncSource: carrier?.source,
      customerConfirmedAt: r.carrierConfirmedAt ?? undefined,
    };
    const { organizationId: _o, ...updateData } = common;
    void _o;
    const profile = existing
      ? await tx.carrierProfile.update({ where: { organizationId }, data: updateData })
      : await tx.carrierProfile.create({ data: common });
    if (r.carrierSnapshotId) await tx.carrierDataSnapshot.update({ where: { id: r.carrierSnapshotId }, data: { carrierProfileId: profile.id } }).catch(() => undefined);
    // Organization address from the public record only fills empty fields.
    if (rec?.physicalAddress) {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      await tx.organization.update({
        where: { id: organizationId },
        data: {
          city: org.city ?? rec.physicalAddress.city, state: org.state ?? rec.physicalAddress.state,
          postalCode: org.postalCode ?? rec.physicalAddress.postalCode, addressLine1: org.addressLine1 ?? rec.physicalAddress.street,
          mcNumber: org.mcNumber ?? rec.mcNumber,
        },
      });
    }
    await writeAuditLog({ actorId: userId, organizationId, action: "onboarding.link", targetType: "onboarding_response", targetId: r.id, metadata: { prefilled: Object.keys(data).filter((k) => k !== "organizationId") } }, tx);
    return profile;
  });
}

/** Resume link from the recovery email: returns the session key to restore. */
export async function resumeFromToken(token: string) {
  if (!token || token.length > 100) return null;
  const r = await db.onboardingResponse.findUnique({ where: { recoveryTokenHash: sha256(token) } });
  if (!r || r.completedAt || r.createdAt < new Date(Date.now() - ONBOARDING_TTL_DAYS * 86_400_000)) return null;
  return r.sessionKey;
}

/** Cron: one reminder per abandoned assessment, only where the visitor asked for it. */
export async function sendOnboardingRecoveryEmails(now = new Date(), limit = 100) {
  const flags = await getSetting("features.flags");
  if (!flags.onboardingRecoveryEmails) return { sent: 0, skipped: "disabled" as const };
  const candidates = await db.onboardingResponse.findMany({
    where: {
      completedAt: null, organizationId: null, recoveryEmail: { not: null }, recoveryConsentAt: { not: null }, recoveryEmailSentAt: null,
      lastActivityAt: { lte: new Date(now.getTime() - 24 * 3_600_000), gte: new Date(now.getTime() - 7 * 86_400_000) },
    },
    take: limit,
  });
  let sent = 0;
  for (const c of candidates) {
    // Rotate the token at send time; only the hash is stored.
    const token = randomBytes(24).toString("base64url");
    const claimed = await db.onboardingResponse.updateMany({ where: { id: c.id, recoveryEmailSentAt: null }, data: { recoveryEmailSentAt: now, recoveryTokenHash: sha256(token) } });
    if (!claimed.count) continue;
    await sendTemplatedEmail("onboarding_recovery", c.recoveryEmail!, { resumeUrl: `${brand.url}/assessment/resume?token=${token}` }, { idempotencyKey: `recovery:${c.id}` });
    sent++;
  }
  return { sent };
}
