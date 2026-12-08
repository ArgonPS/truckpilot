"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  completeAssessment, confirmOnboardingCarrier, lookupForOnboarding, newSessionKey, OnboardingIncompleteError,
  saveOnboardingProgress, setRecoveryConsent,
} from "@/server/modules/onboarding";
import { normalizeUsdot } from "@/server/modules/carriers";
import { getRequestMeta } from "@/server/auth/session";
import { getSetting } from "@/server/settings";
import { unavailableFields, type CarrierRecord } from "@/server/providers/fmcsa/types";
import { ONBOARDING_COOKIE, VISITOR_COOKIE } from "@/lib/attribution";
import { STEPS, validateStep, type PartialAnswers, type StepKey } from "@/lib/questionnaire";
import { checkRateLimit } from "@/lib/rate-limit";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

async function sessionKey(create: boolean): Promise<string | null> {
  const jar = await cookies();
  const existing = jar.get(ONBOARDING_COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{20,64}$/.test(existing)) return existing;
  if (!create) return null;
  const key = newSessionKey();
  jar.set(ONBOARDING_COOKIE, key, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: COOKIE_MAX_AGE });
  return key;
}
async function visitorKey() {
  return (await cookies()).get(VISITOR_COOKIE)?.value ?? null;
}

export type SaveStepState = { ok: boolean; errors?: Record<string, string> };

const stepKeys = STEPS.map((s) => s.key) as [StepKey, ...StepKey[]];

export async function saveStepAction(step: StepKey, answers: PartialAnswers): Promise<SaveStepState> {
  if (!stepKeys.includes(step)) return { ok: false, errors: { form: "Unknown step" } };
  const errors = validateStep(step, answers);
  if (Object.keys(errors).length) return { ok: false, errors };
  const key = (await sessionKey(true))!;
  const def = STEPS.find((s) => s.key === step)!;
  const picked = Object.fromEntries(def.fields.filter((f) => f in answers).map((f) => [f, answers[f]])) as PartialAnswers;
  await saveOnboardingProgress(key, { answers: picked, step, visitorKey: await visitorKey() });
  return { ok: true };
}

export type LookupState =
  | { status: "found"; record: CarrierRecord; isTestData: boolean; retrievedAt: string; sourceLabel: string; unavailableFields: string[] }
  | { status: "not_found"; usdot: string }
  | { status: "unavailable"; usdot: string; reason: string }
  | { status: "error"; message: string };

export async function lookupUsdotAction(input: string): Promise<LookupState> {
  const usdot = normalizeUsdot(input ?? "");
  if (!usdot) return { status: "error", message: "Enter a valid USDOT number (1–8 digits)." };
  const meta = await getRequestMeta();
  if (!checkRateLimit(`onb-lookup:${meta.ipAddress ?? "local"}`, 20, 60_000).allowed) {
    return { status: "error", message: "Too many lookups. Please wait a minute and try again." };
  }
  const flags = await getSetting("features.flags");
  if (!flags.carrierLookup) return { status: "unavailable", usdot, reason: "disabled" };
  const key = (await sessionKey(true))!;
  const r = await lookupForOnboarding(key, usdot, await visitorKey());
  if (r.status === "found") {
    return { status: "found", record: r.record, isTestData: r.isTestData, retrievedAt: r.retrievedAt, sourceLabel: r.sourceLabel, unavailableFields: unavailableFields(r.record) };
  }
  if (r.status === "not_found") return { status: "not_found", usdot };
  return { status: "unavailable", usdot, reason: r.reason };
}

export async function confirmCarrierAction(confirmed: boolean): Promise<{ ok: boolean }> {
  const key = await sessionKey(false);
  if (!key) return { ok: false };
  await confirmOnboardingCarrier(key, confirmed);
  return { ok: true };
}

const emailSchema = z.string().trim().toLowerCase().email().max(200);

export async function setRecoveryEmailAction(email: string | null): Promise<{ ok: boolean; error?: string }> {
  const key = await sessionKey(false);
  if (!key) return { ok: false, error: "Your session expired. Please start again." };
  if (email !== null) {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return { ok: false, error: "Enter a valid email address" };
    email = parsed.data;
  }
  const meta = await getRequestMeta();
  return setRecoveryConsent(key, email, { ...meta, visitorKey: await visitorKey() });
}

export async function submitAssessmentAction(): Promise<SaveStepState> {
  const key = await sessionKey(false);
  if (!key) return { ok: false, errors: { form: "Your session expired. Please start again." } };
  let id: string;
  try {
    const a = await completeAssessment(key, { visitorKey: await visitorKey() });
    id = a.id;
  } catch (err) {
    if (err instanceof OnboardingIncompleteError) return { ok: false, errors: err.fieldErrors };
    throw err;
  }
  redirect(`/assessment/results/${id}`);
}

/** Starts a fresh assessment (new session key). The previous one stays linked to its results. */
export async function restartAssessmentAction() {
  const jar = await cookies();
  jar.delete(ONBOARDING_COOKIE);
  await sessionKey(true);
  redirect("/assessment");
}
