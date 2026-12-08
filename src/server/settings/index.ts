import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertStaffPermission, type StaffContext } from "@/server/auth/session";

/**
 * Admin-editable runtime configuration stored in `system_settings`. Every key has a schema and a
 * default; invalid stored values fall back to the default (and are logged) rather than crashing.
 */
const providerName = z.enum(["local_census", "fmcsa_qc_mobile", "socrata_census", "mock"]);
const condition: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(condition).min(1) }),
    z.object({ any: z.array(condition).min(1) }),
    z.object({ field: z.string().min(1).max(60), op: z.enum(["eq", "neq", "in", "gte", "lte", "includes"]), value: z.unknown() }),
    z.object({ always: z.literal(true) }),
  ]),
);
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { field: string; op: "eq" | "neq" | "in" | "gte" | "lte" | "includes"; value: unknown }
  | { always: true };

const topic = z.object({
  categoryKey: z.string().min(1).max(60),
  when: condition,
  /** When true the topic is shown as "needs more information" instead of "may apply". */
  unsureWhen: condition.optional(),
  /** When true the topic is listed under "Good places to start" (based on the customer's own answers). */
  priorityWhen: condition.optional(),
  why: z.string().min(5).max(300),
  documents: z.array(z.string().min(1).max(120)).max(10).default([]),
  tasks: z.array(z.string().min(1).max(160)).max(10).default([]),
  professionalReview: z.boolean().default(false),
});
export type AssessmentTopic = z.infer<typeof topic>;

const trackingId = (re: RegExp) => z.string().trim().max(40).refine((v) => v === "" || re.test(v), "Invalid ID format");

export const SETTINGS = {
  "carriers.provider_order": {
    label: "Carrier lookup provider order",
    description: "Providers are tried in this order. The mock provider only ever runs outside production.",
    schema: z.array(providerName).min(1).max(4),
    default: ["local_census", "fmcsa_qc_mobile", "socrata_census", "mock"] as z.infer<typeof providerName>[],
  },
  "carriers.disabled_providers": {
    label: "Disabled carrier providers",
    description: "Providers listed here are skipped entirely (kill switch).",
    schema: z.array(providerName).max(4),
    default: [] as z.infer<typeof providerName>[],
  },
  "carriers.tuning": {
    label: "Carrier lookup tuning",
    description: "Timeouts, retries, cache lifetime, per-provider rate limit and circuit breaker.",
    schema: z.object({
      timeoutMs: z.number().int().min(500).max(20_000),
      retries: z.number().int().min(0).max(2),
      cacheTtlHours: z.number().int().min(0).max(24 * 30),
      perProviderPerMinute: z.number().int().min(1).max(10_000),
      circuitFailureThreshold: z.number().int().min(1).max(50),
      circuitOpenSeconds: z.number().int().min(5).max(3600),
    }),
    default: { timeoutMs: 6000, retries: 1, cacheTtlHours: 24, perProviderPerMinute: 120, circuitFailureThreshold: 5, circuitOpenSeconds: 60 },
  },
  "features.flags": {
    label: "Feature flags",
    description: "Turn funnel features on or off without a deploy.",
    schema: z.object({
      carrierLookup: z.boolean(),
      checkout: z.boolean(),
      onboardingRecoveryEmails: z.boolean(),
      consentBanner: z.boolean(),
    }),
    default: { carrierLookup: true, checkout: true, onboardingRecoveryEmails: false, consentBanner: true },
  },
  "tracking.config": {
    label: "Analytics and ads tracking IDs",
    description: "Blank values fall back to the environment variables. Tags load only after visitor consent.",
    schema: z.object({
      gtmContainerId: trackingId(/^GTM-[A-Z0-9]{4,12}$/),
      ga4MeasurementId: trackingId(/^G-[A-Z0-9]{4,14}$/),
      googleAdsId: trackingId(/^AW-\d{6,14}$/),
      googleAdsPurchaseLabel: z.string().trim().max(60),
      googleAdsLeadLabel: z.string().trim().max(60),
    }),
    default: { gtmContainerId: "", ga4MeasurementId: "", googleAdsId: "", googleAdsPurchaseLabel: "", googleAdsLeadLabel: "" },
  },
  "questionnaire.settings": {
    label: "Questionnaire settings",
    description: "Optional steps of the free assessment questionnaire.",
    schema: z.object({ showServicesStep: z.boolean(), offerRecoveryEmail: z.boolean() }),
    default: { showServicesStep: true, offerRecoveryEmail: true },
  },
  "assessment.plan_suggestion": {
    label: "Plan suggestion thresholds",
    description: "Which plan the assessment suggests. Managed is never suggested while it is not purchasable.",
    schema: z.object({
      professionalMinVehicles: z.number().int().min(1).max(1000),
      professionalMinDrivers: z.number().int().min(1).max(1000),
      professionalIfCdlDrivers: z.boolean(),
      professionalIfHazmat: z.boolean(),
    }),
    default: { professionalMinVehicles: 2, professionalMinDrivers: 2, professionalIfCdlDrivers: true, professionalIfHazmat: true },
  },
  "assessment.topic_map": {
    label: "Assessment topics",
    description: "Preliminary, informational topics shown on assessment results. Not compliance rules; never shown as violations.",
    schema: z.array(topic).max(40),
    default: [] as AssessmentTopic[],
  },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]["schema"]>;

const TTL_MS = 30_000;
const cache = new Map<string, { value: unknown; at: number }>();

export function clearSettingsCache() {
  cache.clear();
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as SettingValue<K>;
  const def = SETTINGS[key];
  const row = await db.systemSetting.findUnique({ where: { key } });
  let value: unknown = def.default;
  if (row) {
    const parsed = def.schema.safeParse(row.value);
    if (parsed.success) value = parsed.data;
  }
  cache.set(key, { value, at: Date.now() });
  return value as SettingValue<K>;
}

export async function updateSetting<K extends SettingKey>(
  staff: StaffContext,
  key: K,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
) {
  assertStaffPermission(staff, "admin:settings:manage");
  const def = SETTINGS[key];
  if (!def) throw new Error("Unknown setting");
  const value = def.schema.parse(input) as Prisma.InputJsonValue;
  await db.$transaction(async (tx) => {
    const before = await tx.systemSetting.findUnique({ where: { key } });
    await tx.systemSetting.upsert({
      where: { key },
      update: { value, updatedById: staff.userId },
      create: { key, value, description: def.description, updatedById: staff.userId },
    });
    await writeAuditLog(
      { actorId: staff.userId, actorRole: staff.platformRole, action: "admin.setting.update", targetType: "system_setting", targetId: key, metadata: { before: (before?.value ?? null) as Prisma.InputJsonValue, after: value }, ...meta },
      tx,
    );
  });
  cache.delete(key);
}

/** Evaluates a condition against a flat record of answers. Unknown fields evaluate to false. */
export function evaluateCondition(c: Condition, facts: Record<string, unknown>): boolean {
  if ("always" in c) return true;
  if ("all" in c) return c.all.every((x) => evaluateCondition(x, facts));
  if ("any" in c) return c.any.some((x) => evaluateCondition(x, facts));
  const v = facts[c.field];
  if (v === undefined || v === null) return false;
  switch (c.op) {
    case "eq": return v === c.value;
    case "neq": return v !== c.value;
    case "in": return Array.isArray(c.value) && c.value.includes(v);
    case "gte": return typeof v === "number" && typeof c.value === "number" && v >= c.value;
    case "lte": return typeof v === "number" && typeof c.value === "number" && v <= c.value;
    case "includes": return Array.isArray(v) && v.includes(c.value);
  }
}
