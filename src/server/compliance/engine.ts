import "server-only";
import type { DocumentCategory, Prisma, TaskStatus, TaskSubjectType } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { evaluateTri, type Facts } from "@/lib/compliance/conditions";
import { ANCHOR_TYPES, computeDeadline, type DeadlineLogic } from "@/lib/compliance/deadlines";
import { asDate, isoDate, todayIn } from "@/lib/compliance/dates";
import { ORG_FACT_KEYS } from "@/lib/compliance/facts";
import { formatDate } from "@/lib/format";

/**
 * Compliance task generation.
 *
 * Two sources create tasks automatically:
 *  - rule:   active rules whose current version is APPROVED by a qualified reviewer. Unreviewed rules
 *            never generate tasks. Unknown applicability creates an APPLICABILITY_UNKNOWN task, never a
 *            violation.
 *  - record: expiration and due dates the customer entered (licenses, medical cards, registrations,
 *            inspections, insurance, documents, scheduled maintenance). These are reminders about the
 *            customer's own records and make no regulatory claim.
 * Customers can also create their own (custom) tasks, optionally recurring.
 *
 * Generation is idempotent: each occurrence has a stable occurrence key, unique per organization.
 */

export const OPEN_STATUSES: TaskStatus[] = ["NOT_STARTED", "IN_PROGRESS", "AWAITING_DOCUMENTATION", "AWAITING_CUSTOMER_CONFIRMATION", "UNDER_PROFESSIONAL_REVIEW", "OVERDUE", "APPLICABILITY_UNKNOWN"];
const OVERDUE_FROM: TaskStatus[] = ["NOT_STARTED", "IN_PROGRESS", "AWAITING_DOCUMENTATION", "AWAITING_CUSTOMER_CONFIRMATION"];

export interface SubjectFacts { id: string; name: string; facts: Facts }
export interface FactBundle { org: Facts; drivers: SubjectFacts[]; vehicles: SubjectFacts[]; timezone: string }

export interface DesiredTask {
  occurrenceKey: string;
  scopeKey: string;
  replaceable: boolean; // a newer key in the same scope supersedes this one (anchor dates, unknown, needs-date)
  source: "rule" | "record";
  sourceRef: string | null;
  title: string;
  instructions: string | null;
  status: TaskStatus;
  dueOn: Date | null;
  subjectType: TaskSubjectType;
  driverId: string | null;
  vehicleId: string | null;
  ruleId: string | null;
  ruleVersionId: string | null;
  regulatoryReference: string | null;
}

const vehicleName = (v: { unitNumber: string | null; year: number | null; make: string | null; type: string }) =>
  v.unitNumber ? `Unit ${v.unitNumber}` : [v.year, v.make].filter(Boolean).join(" ") || (v.type === "TRAILER" ? "Trailer" : "Vehicle");

export async function loadFactBundle(organizationId: string): Promise<FactBundle> {
  const [org, drivers, vehicles, onboarding] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: organizationId }, include: { carrierProfile: true } }),
    db.driver.findMany({ where: { organizationId, status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    db.vehicle.findMany({ where: { organizationId, status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } }, orderBy: { createdAt: "asc" } }),
    db.onboardingResponse.findFirst({ where: { organizationId, completedAt: { not: null } }, orderBy: { completedAt: "desc" }, select: { answers: true } }),
  ]);
  const facts: Facts = {};
  // Lowest precedence: public record and assessment answers. Highest: facts the customer confirmed.
  const op = org.carrierProfile?.carrierOperation;
  if (op === "INTERSTATE") facts["operation.interstate"] = true;
  else if (op === "INTRASTATE_HAZMAT" || op === "INTRASTATE_NON_HAZMAT") facts["operation.interstate"] = false;
  if (typeof org.carrierProfile?.hazmat === "boolean") facts["operation.hazmat"] = org.carrierProfile.hazmat;
  const a = (onboarding?.answers ?? {}) as Record<string, unknown>;
  if (a.operationScope === "interstate" || a.operationScope === "both") facts["operation.interstate"] = true;
  else if (a.operationScope === "intrastate") facts["operation.interstate"] = false;
  if (a.operationType === "for_hire") facts["operation.forHire"] = true;
  else if (a.operationType === "private") facts["operation.forHire"] = false;
  if (a.hazmat === "yes") facts["operation.hazmat"] = true;
  else if (a.hazmat === "no") facts["operation.hazmat"] = false;
  if (a.cdlDrivers === "yes") facts["fleet.requiresCdl"] = true;
  else if (a.cdlDrivers === "no") facts["fleet.requiresCdl"] = false;
  if (a.newEntrant === "yes") facts["profile.isNewEntrant"] = true;
  else if (a.newEntrant === "no") facts["profile.isNewEntrant"] = false;
  // Fleet data the customer entered.
  if (drivers.some((d) => d.cdlRequired === true)) facts["fleet.requiresCdl"] = true;
  if (vehicles.some((v) => (v.gvwrPounds ?? 0) > 10_000)) facts["fleet.gvwrOver10k"] = true;
  if (vehicles.some((v) => v.iftaQualified === true)) facts["ifta.qualifiedVehicle"] = true;
  if (vehicles.some((v) => v.irpApportioned === true)) facts["irp.apportioned"] = true;
  const confirmed = (org.complianceFacts ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(confirmed)) if (ORG_FACT_KEYS.has(k) && v !== null && v !== undefined) facts[k] = v;
  facts["profile.hasUsdot"] = Boolean(org.usdotNumber);
  if (org.usdotNumber) facts["profile.usdotNumber"] = org.usdotNumber;

  const d = (x: Date | null) => (x ? isoDate(x) : null);
  return {
    timezone: org.timezone,
    org: facts,
    drivers: drivers.map((dr) => ({
      id: dr.id, name: `${dr.firstName} ${dr.lastName}`.trim(),
      facts: { ...facts, "driver.cdlRequired": dr.cdlRequired, "driver.licenseExpiresOn": d(dr.licenseExpiresOn), "driver.medicalCertExpiresOn": d(dr.medicalCertExpiresOn), "driver.lastMvrReviewOn": d(dr.lastMvrReviewOn), "driver.lastClearinghouseQueryOn": d(dr.lastClearinghouseQueryOn), "driver.employmentStartDate": d(dr.employmentStartDate) },
    })),
    vehicles: vehicles.map((v) => ({
      id: v.id, name: vehicleName(v),
      facts: { ...facts, "vehicle.type": v.type, "vehicle.gvwrPounds": v.gvwrPounds, "vehicle.iftaQualified": v.iftaQualified, "vehicle.irpApportioned": v.irpApportioned, "vehicle.registrationExpiresOn": d(v.registrationExpiresOn), "vehicle.inspectionExpiresOn": d(v.inspectionExpiresOn), "vehicle.insuranceExpiresOn": d(v.insuranceExpiresOn) },
    })),
  };
}

type RuleWithVersion = { id: string; key: string; version: { id: string; title: string; description: string; instructions: string | null; subjectType: TaskSubjectType; applicability: unknown; deadlineLogic: unknown; sourceCitation: string } };

/** Desired tasks for one rule version against an organization. Pure apart from its inputs; used for previews too. */
export function desiredTasksForRule(rule: RuleWithVersion, bundle: FactBundle, today: Date): DesiredTask[] {
  const v = rule.version;
  const subjects: { ref: string; facts: Facts; name: string | null; driverId: string | null; vehicleId: string | null }[] =
    v.subjectType === "DRIVER" ? bundle.drivers.map((s) => ({ ref: `driver:${s.id}`, facts: s.facts, name: s.name, driverId: s.id, vehicleId: null }))
    : v.subjectType === "VEHICLE" ? bundle.vehicles.map((s) => ({ ref: `vehicle:${s.id}`, facts: s.facts, name: s.name, driverId: null, vehicleId: s.id }))
    : [{ ref: "org", facts: bundle.org, name: null, driverId: null, vehicleId: null }];
  const out: DesiredTask[] = [];
  for (const s of subjects) {
    const applies = evaluateTri(v.applicability, s.facts);
    if (applies === false) continue;
    const scopeKey = `rule:${rule.key}:${s.ref}`;
    const base = {
      scopeKey, source: "rule" as const, sourceRef: rule.key, subjectType: v.subjectType, driverId: s.driverId, vehicleId: s.vehicleId,
      ruleId: rule.id, ruleVersionId: v.id, regulatoryReference: v.sourceCitation,
    };
    const titled = (t: string) => (s.name ? `${t} – ${s.name}` : t);
    if (applies === null) {
      out.push({ ...base, occurrenceKey: `${scopeKey}:unknown`, replaceable: true, title: titled(`Confirm whether this applies: ${v.title}`), instructions: `We need a bit more information about your operation to know whether this applies. Update your compliance profile, or mark it not applicable if it doesn't apply to you.\n\n${v.description}`, status: "APPLICABILITY_UNKNOWN", dueOn: null });
      continue;
    }
    const logic = v.deadlineLogic as DeadlineLogic;
    const dl = computeDeadline(logic, s.facts, today);
    const anchored = ANCHOR_TYPES.has(logic?.type ?? "");
    if (dl.kind === "once") out.push({ ...base, occurrenceKey: `${scopeKey}:once`, replaceable: false, title: titled(v.title), instructions: v.instructions ?? v.description, status: "NOT_STARTED", dueOn: null });
    else if (dl.kind === "missing") out.push({ ...base, occurrenceKey: `${scopeKey}:needs-date`, replaceable: true, title: titled(v.title), instructions: `Add the date this depends on (${dl.field.split(".").pop()}) so we can calculate the due date.\n\n${v.instructions ?? v.description}`, status: "AWAITING_CUSTOMER_CONFIRMATION", dueOn: null });
    else out.push({ ...base, occurrenceKey: `${scopeKey}:${dl.periodKey}`, replaceable: anchored, title: titled(v.title), instructions: [v.instructions ?? v.description, dl.note].filter(Boolean).join("\n\n"), status: "NOT_STARTED", dueOn: dl.dueOn });
  }
  return out;
}

// Categories whose expiration is tracked on the driver/vehicle record itself (avoids duplicate reminders).
const SYNCED_DRIVER_CATEGORIES: DocumentCategory[] = ["CDL", "MEDICAL_CERTIFICATE"];
const SYNCED_VEHICLE_CATEGORIES: DocumentCategory[] = ["VEHICLE_REGISTRATION", "INSPECTION_REPORT", "INSURANCE"];
const RECORD_INSTRUCTIONS = "Based on the date you entered. When it's renewed, record the new date or upload the new document and this reminder closes automatically.";

export async function desiredRecordTasks(organizationId: string, bundle: FactBundle): Promise<DesiredTask[]> {
  const out: DesiredTask[] = [];
  const push = (scope: string, sourceRef: string, title: string, date: Date, subject: { driverId?: string; vehicleId?: string } = {}) =>
    out.push({
      occurrenceKey: `${scope}:${isoDate(date)}`, scopeKey: scope, replaceable: true, source: "record", sourceRef, title: `${title} (${formatDate(date)})`,
      instructions: RECORD_INSTRUCTIONS, status: "NOT_STARTED", dueOn: date,
      subjectType: subject.driverId ? "DRIVER" : subject.vehicleId ? "VEHICLE" : "ORGANIZATION", driverId: subject.driverId ?? null, vehicleId: subject.vehicleId ?? null,
      ruleId: null, ruleVersionId: null, regulatoryReference: null,
    });
  for (const d of bundle.drivers) {
    const lic = asDate(d.facts["driver.licenseExpiresOn"]);
    if (lic) push(`record:driver.licenseExpiresOn:${d.id}`, "driver.licenseExpiresOn", `Driver's license expires – ${d.name}`, lic, { driverId: d.id });
    const med = asDate(d.facts["driver.medicalCertExpiresOn"]);
    if (med) push(`record:driver.medicalCertExpiresOn:${d.id}`, "driver.medicalCertExpiresOn", `Medical certificate expires – ${d.name}`, med, { driverId: d.id });
  }
  for (const v of bundle.vehicles) {
    const reg = asDate(v.facts["vehicle.registrationExpiresOn"]);
    if (reg) push(`record:vehicle.registrationExpiresOn:${v.id}`, "vehicle.registrationExpiresOn", `Registration expires – ${v.name}`, reg, { vehicleId: v.id });
    const insp = asDate(v.facts["vehicle.inspectionExpiresOn"]);
    if (insp) push(`record:vehicle.inspectionExpiresOn:${v.id}`, "vehicle.inspectionExpiresOn", `Periodic inspection due – ${v.name}`, insp, { vehicleId: v.id });
    const ins = asDate(v.facts["vehicle.insuranceExpiresOn"]);
    if (ins) push(`record:vehicle.insuranceExpiresOn:${v.id}`, "vehicle.insuranceExpiresOn", `Insurance expires – ${v.name}`, ins, { vehicleId: v.id });
  }
  const orgIns = asDate(bundle.org["org.insuranceExpiresOn"]);
  if (orgIns) push("record:org.insuranceExpiresOn:org", "org.insuranceExpiresOn", "Company insurance renews", orgIns);

  const activeDrivers = new Set(bundle.drivers.map((d) => d.id));
  const activeVehicles = new Set(bundle.vehicles.map((v) => v.id));
  const docs = await db.document.findMany({
    where: { organizationId, deletedAt: null, status: { in: ["ACTIVE", "PENDING_SCAN"] }, expiresOn: { not: null } },
    select: { id: true, title: true, expiresOn: true, category: true, driverId: true, vehicleId: true },
  });
  for (const doc of docs) {
    if (doc.driverId && !activeDrivers.has(doc.driverId)) continue;
    if (doc.vehicleId && !activeVehicles.has(doc.vehicleId)) continue;
    if (doc.driverId && SYNCED_DRIVER_CATEGORIES.includes(doc.category)) continue;
    if (doc.vehicleId && SYNCED_VEHICLE_CATEGORIES.includes(doc.category)) continue;
    push(`record:document.expiresOn:${doc.id}`, "document.expiresOn", `Document expires – ${doc.title}`, doc.expiresOn!, { driverId: doc.driverId ?? undefined, vehicleId: doc.vehicleId ?? undefined });
  }
  // Scheduled maintenance: the latest record per vehicle and category that has a next due date.
  const maint = await db.maintenanceRecord.findMany({
    where: { organizationId, nextDueOn: { not: null }, vehicleId: { in: [...activeVehicles] } },
    orderBy: { performedOn: "desc" },
    select: { id: true, vehicleId: true, category: true, nextDueOn: true },
  });
  const seen = new Set<string>();
  for (const m of maint) {
    const k = `${m.vehicleId}:${m.category}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const v = bundle.vehicles.find((x) => x.id === m.vehicleId)!;
    push(`record:maintenance.nextDueOn:${k}`, "maintenance.nextDueOn", `Scheduled ${m.category} maintenance – ${v.name}`, m.nextDueOn!, { vehicleId: m.vehicleId });
  }
  return out;
}

export async function loadActiveRules(): Promise<RuleWithVersion[]> {
  const rules = await db.complianceRule.findMany({
    where: { isActive: true, currentVersion: { reviewStatus: "APPROVED" } },
    include: { currentVersion: true },
  });
  return rules.filter((r) => r.currentVersion).map((r) => ({ id: r.id, key: r.key, version: r.currentVersion! }));
}

const scopeOf = (key: string) => key.slice(0, key.lastIndexOf(":"));

export interface SyncResult { created: number; closed: number; overdue: number }

/** Brings an organization's generated tasks in line with its current data. Safe to run any number of times. */
export async function syncOrganizationTasks(organizationId: string, now = new Date()): Promise<SyncResult> {
  const bundle = await loadFactBundle(organizationId);
  const today = todayIn(bundle.timezone, now);
  const rules = await loadActiveRules();
  const desired = [...rules.flatMap((r) => desiredTasksForRule(r, bundle, today)), ...(await desiredRecordTasks(organizationId, bundle))];
  const desiredKeys = new Set(desired.map((d) => d.occurrenceKey));
  const scopes = new Set(desired.map((d) => d.scopeKey));

  return db.$transaction(async (tx) => {
    const created = await tx.complianceTask.createMany({
      data: desired.map((d) => ({
        organizationId, occurrenceKey: d.occurrenceKey, source: d.source, sourceRef: d.sourceRef, title: d.title.slice(0, 300), instructions: d.instructions,
        status: d.status, dueOn: d.dueOn, subjectType: d.subjectType, driverId: d.driverId, vehicleId: d.vehicleId, ruleId: d.ruleId, ruleVersionId: d.ruleVersionId,
        regulatoryReference: d.regulatoryReference,
      })),
      skipDuplicates: true,
    });
    const open = await tx.complianceTask.findMany({
      where: { organizationId, source: { in: ["rule", "record"] }, status: { in: OPEN_STATUSES }, occurrenceKey: { not: null } },
      select: { id: true, occurrenceKey: true, status: true },
    });
    const closeIds: { id: string; from: TaskStatus; reason: string }[] = [];
    for (const t of open) {
      const key = t.occurrenceKey!;
      if (desiredKeys.has(key)) continue;
      const scope = scopeOf(key);
      const suffix = key.slice(key.lastIndexOf(":") + 1);
      if (!scopes.has(scope)) closeIds.push({ id: t.id, from: t.status, reason: "No longer applies to your current information" });
      else if (key.startsWith("record:") || suffix === "unknown" || suffix === "needs-date" || desired.some((d) => d.scopeKey === scope && d.replaceable)) {
        closeIds.push({ id: t.id, from: t.status, reason: "Replaced by updated information" });
      }
      // Fixed schedules (annual, quarterly, biennial) keep earlier open occurrences until completed.
    }
    if (closeIds.length) {
      await tx.complianceTask.updateMany({ where: { id: { in: closeIds.map((c) => c.id) } }, data: { status: "NOT_APPLICABLE" } });
      await tx.taskActivity.createMany({ data: closeIds.map((c) => ({ taskId: c.id, action: "auto_closed", fromStatus: c.from, toStatus: "NOT_APPLICABLE" as const, metadata: { reason: c.reason } as Prisma.InputJsonValue })) });
    }
    const overdueRows = await tx.complianceTask.findMany({ where: { organizationId, status: { in: OVERDUE_FROM }, dueOn: { lt: today } }, select: { id: true, status: true } });
    if (overdueRows.length) {
      await tx.complianceTask.updateMany({ where: { id: { in: overdueRows.map((r) => r.id) } }, data: { status: "OVERDUE" } });
      await tx.taskActivity.createMany({ data: overdueRows.map((r) => ({ taskId: r.id, action: "overdue", fromStatus: r.status, toStatus: "OVERDUE" as const })) });
    }
    return { created: created.count, closed: closeIds.length, overdue: overdueRows.length };
  });
}

/** Runs task sync after a data change without failing the user's action if generation hits an error. */
export async function syncTasksQuietly(organizationId: string) {
  try {
    return await syncOrganizationTasks(organizationId);
  } catch (err) {
    const { logger } = await import("@/lib/logger");
    logger.error("tasks.sync_failed", { organizationId, err: String(err) });
    return null;
  }
}
