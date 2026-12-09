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
    default: { showServicesStep: false, offerRecoveryEmail: true },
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
  "billing.access": {
    label: "Subscription access rules",
    description: "Grace period for failed payments, tolerance for a missed renewal, read-only retention after cancellation, and fleet limit enforcement.",
    schema: z.object({
      pastDueGraceDays: z.number().int().min(0).max(30),
      periodEndGraceDays: z.number().int().min(0).max(14),
      readOnlyRetentionDays: z.number().int().min(30).max(3650),
      fleetLimitMode: z.enum(["off", "warn", "enforce"]),
    }),
    default: { pastDueGraceDays: 7, periodEndGraceDays: 3, readOnlyRetentionDays: 90, fleetLimitMode: "enforce" as "off" | "warn" | "enforce" },
  },
  "reminders.schedule": {
    label: "Reminder schedule",
    description: "When reminders go out for dates customers track (documents, licenses, registrations, custom tasks). Rule-based tasks use each rule's own schedule.",
    schema: z.object({
      daysBefore: z.array(z.number().int().min(0).max(365)).max(10),
      daysAfter: z.array(z.number().int().min(1).max(365)).max(5),
      emailEnabled: z.boolean(),
    }),
    default: { daysBefore: [60, 30, 14, 7, 1, 0], daysAfter: [1, 7, 30], emailEnabled: true },
  },
  "dq.checklist": {
    label: "Driver qualification file checklist",
    description: "Organizational checklist of items customers keep in each driver's file. Pending professional review: it helps organize records and does not state legal requirements.",
    schema: z.array(z.object({
      key: z.string().regex(/^[a-z0-9_]{2,40}$/),
      label: z.string().trim().min(2).max(120),
      help: z.string().trim().max(300),
      category: z.enum(["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "TRAINING_CERTIFICATE", "GENERAL"]),
      tracksExpiration: z.boolean(),
    })).max(30),
    default: [
      { key: "application", label: "Employment application", help: "The driver's signed application for employment.", category: "DRIVER_QUALIFICATION", tracksExpiration: false },
      { key: "license_copy", label: "Driver's license copy", help: "A copy of the current license. Add the expiration date to get renewal reminders.", category: "CDL", tracksExpiration: true },
      { key: "medical_certificate", label: "Medical examiner's certificate", help: "The current medical card. Add the expiration date to get renewal reminders.", category: "MEDICAL_CERTIFICATE", tracksExpiration: true },
      { key: "mvr_initial", label: "Motor vehicle record (pre-hire)", help: "Driving record obtained when the driver was hired.", category: "DRIVER_QUALIFICATION", tracksExpiration: false },
      { key: "mvr_annual", label: "Annual driving record review", help: "Most recent annual review of the driver's record.", category: "DRIVER_QUALIFICATION", tracksExpiration: true },
      { key: "road_test", label: "Road test certificate or equivalent", help: "Certificate of road test, or the document accepted in its place.", category: "DRIVER_QUALIFICATION", tracksExpiration: false },
      { key: "employer_history", label: "Previous employer safety history", help: "Responses to safety performance history inquiries.", category: "DRIVER_QUALIFICATION", tracksExpiration: false },
      { key: "clearinghouse", label: "Clearinghouse query record", help: "Record of the most recent Drug and Alcohol Clearinghouse query, where it applies.", category: "DRIVER_QUALIFICATION", tracksExpiration: true },
    ],
  },
  "audit.checklist": {
    label: "Audit preparation checklist",
    description: "Records the audit preparation workspace gathers. Organizational aid pending professional review: it does not state legal requirements or predict an audit outcome. scope: org (company records), vehicle (one row per active vehicle). match: category (newest active document in a listed category counts) or linked (the customer links a document).",
    schema: z.object({
      includeDriverFiles: z.boolean(),
      items: z.array(z.object({
        key: z.string().regex(/^[a-z0-9_]{2,40}$/),
        label: z.string().trim().min(2).max(120),
        help: z.string().trim().max(400),
        section: z.string().trim().min(2).max(60),
        scope: z.enum(["org", "vehicle"]),
        categories: z.array(z.enum(["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "VEHICLE_REGISTRATION", "INSURANCE", "INSPECTION_REPORT", "MAINTENANCE_RECORD", "OPERATING_AUTHORITY", "TAX_REGISTRATION", "SAFETY_AUDIT", "TRAINING_CERTIFICATE", "GENERAL"])).min(1).max(4),
        match: z.enum(["category", "linked"]),
        tracksExpiration: z.boolean(),
      })).max(40),
    }),
    default: {
      includeDriverFiles: true,
      items: [
        { key: "operating_authority", label: "USDOT registration and operating authority records", help: "Your registration confirmation and, if you hold one, your operating authority.", section: "Company records", scope: "org", categories: ["OPERATING_AUTHORITY"], match: "category", tracksExpiration: false },
        { key: "insurance", label: "Insurance certificate or filing", help: "Your current certificate of insurance or filing confirmation.", section: "Company records", scope: "org", categories: ["INSURANCE"], match: "category", tracksExpiration: true },
        { key: "tax_registrations", label: "Tax and registration filings", help: "For example UCR, IFTA or heavy vehicle use tax records, where they apply to you.", section: "Company records", scope: "org", categories: ["TAX_REGISTRATION"], match: "category", tracksExpiration: false },
        { key: "drug_alcohol_program", label: "Drug and alcohol testing program records", help: "Your written policy, consortium or testing provider agreement, and testing summaries, where they apply to you.", section: "Drug and alcohol program", scope: "org", categories: ["GENERAL", "SAFETY_AUDIT"], match: "linked", tracksExpiration: false },
        { key: "hos_records", label: "Hours-of-service records sample", help: "Records of duty status and supporting documents for a recent period, exported from your ELD or logbook.", section: "Hours of service", scope: "org", categories: ["GENERAL"], match: "linked", tracksExpiration: false },
        { key: "accident_register", label: "Accident register", help: "Your list of recordable accidents, or a note that there were none. A template is available under Templates.", section: "Company records", scope: "org", categories: ["GENERAL", "SAFETY_AUDIT"], match: "linked", tracksExpiration: false },
        { key: "prior_audits", label: "Previous audit or review correspondence", help: "Letters or reports from any earlier safety audit or review, if you have them.", section: "Company records", scope: "org", categories: ["SAFETY_AUDIT"], match: "category", tracksExpiration: false },
        { key: "vehicle_registration", label: "Registration", help: "Current registration for this vehicle.", section: "Vehicle records", scope: "vehicle", categories: ["VEHICLE_REGISTRATION"], match: "category", tracksExpiration: true },
        { key: "vehicle_inspection", label: "Periodic inspection report", help: "Most recent periodic inspection report for this vehicle.", section: "Vehicle records", scope: "vehicle", categories: ["INSPECTION_REPORT"], match: "category", tracksExpiration: true },
        { key: "vehicle_maintenance", label: "Maintenance records", help: "Inspection, repair and maintenance records for this vehicle.", section: "Vehicle records", scope: "vehicle", categories: ["MAINTENANCE_RECORD"], match: "category", tracksExpiration: false },
      ],
    },
  },
  "retention.policy": {
    label: "Data retention",
    description: "Automated deletion. Ended subscriptions stay read-only for billing.access.readOnlyRetentionDays, then the organization's records and files are deleted (billing records and audit logs are kept). Owners can request deletion, which runs after deletionGraceDays. Deleted documents are purged after deletedDocumentDays.",
    schema: z.object({
      purgeLapsedAccounts: z.boolean(),
      deletionGraceDays: z.number().int().min(1).max(90),
      deletedDocumentDays: z.number().int().min(1).max(365),
      noticeDaysBefore: z.array(z.number().int().min(1).max(90)).max(4),
    }),
    default: { purgeLapsedAccounts: true, deletionGraceDays: 30, deletedDocumentDays: 30, noticeDaysBefore: [30, 7] },
  },
  "operations.schedule": {
    label: "Monitoring and report schedule",
    description: "How often public carrier records are checked, and whether the monthly summary and Monday digest are sent. A failed or empty public feed is reported as unavailable. It is never treated as a violation.",
    schema: z.object({
      monitorIntervalHours: z.number().int().min(6).max(168),
      monthlyReportEnabled: z.boolean(),
      weeklyDigestEnabled: z.boolean(),
      safetyImportEnabled: z.boolean(),
    }),
    default: { monitorIntervalHours: 24, monthlyReportEnabled: true, weeklyDigestEnabled: true, safetyImportEnabled: true },
  },
  "clearinghouse.deadlines": {
    label: "Clearinghouse deadline calculation",
    description: "Off until a qualified reviewer confirms the deadline rule. While off, query records are stored and no next-query date is calculated.",
    schema: z.object({ validated: z.boolean() }),
    default: { validated: false },
  },
  "integrations.testing_consortium": {
    label: "Drug and alcohol testing consortium",
    description: "Stays off until a written agreement with a qualified consortium is in place. The product does not pretend a pool exists.",
    schema: z.object({
      enabled: z.boolean(),
      providerName: z.string().max(120),
      notes: z.string().max(2000),
    }),
    default: { enabled: false, providerName: "", notes: "" },
  },
  "integrations.filing": {
    label: "Government filing assistance",
    description: "Stays off. A future per-filing fee would be separate from the subscription and from any government fee, and only after explicit approval.",
    schema: z.object({
      enabled: z.boolean(),
      notes: z.string().max(2000),
    }),
    default: { enabled: false, notes: "" },
  },
  "support.assistant": {
    label: "Help assistant",
    description: "Off for customers. Neither plan includes it, and no AI provider is configured.",
    schema: z.object({
      enabled: z.boolean(),
      dailyLimitPerOrg: z.number().int().min(0).max(1000),
      maxArticles: z.number().int().min(1).max(10),
    }),
    default: { enabled: true, dailyLimitPerOrg: 30, maxArticles: 5 },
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
