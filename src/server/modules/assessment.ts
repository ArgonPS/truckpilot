import "server-only";
import { createHash } from "node:crypto";
import type { CarrierRecord } from "@/server/providers/fmcsa";
import { evaluateCondition, type AssessmentTopic, type SettingValue } from "@/server/settings";
import { answersToFacts, type Answers, CARGO_OPTIONS } from "@/lib/questionnaire";

/**
 * Builds the preliminary, informational assessment. Pure function: easy to test and to re-run.
 *
 * Honesty rules enforced here:
 * - Topics say "may apply" / "needs more information"; nothing is labelled a violation.
 * - No deadlines, fines, ratings or deficiencies are generated.
 * - Missing public data is listed as "not available", never interpreted.
 * - Every company fact carries its provenance (public record vs. customer provided).
 */
export type Provenance = "PUBLIC_RECORD" | "CUSTOMER_PROVIDED" | "NOT_AVAILABLE";

export interface AssessmentResult {
  version: 1;
  generatedAt: string;
  company: { label: string; value: string | null; provenance: Provenance; source?: string }[];
  publicRecord: { found: boolean; source: string | null; sourceLabel: string | null; retrievedAt: string | null; isTestData: boolean; unavailableFields: string[] };
  differences: { field: string; publicValue: string; customerValue: string }[];
  startHere: AssessmentTopicResult[];
  topics: AssessmentTopicResult[];
  needsInformation: { topic: string; reason: string }[];
  professionalReview: { topic: string; reason: string }[];
  recommendedDocuments: string[];
  recommendedTasks: string[];
  suggestedPlan: { key: string; name: string; reason: string } | null;
  services: { slug: string; name: string; availability: string; priceCents: number }[];
  disclaimer: string;
}

export interface AssessmentTopicResult {
  categoryKey: string;
  name: string;
  status: "may_apply" | "needs_information";
  why: string;
  documents: string[];
  tasks: string[];
  professionalReview: boolean;
}

export interface BuildInput {
  answers: Answers;
  carrier: { record: CarrierRecord; source: string; sourceLabel: string; retrievedAt: string; isTestData: boolean; unavailableFields: string[] } | null;
  topics: AssessmentTopic[];
  categories: { key: string; name: string }[];
  plans: { key: string; name: string; isPurchasable: boolean; isVisible: boolean }[];
  planRules: SettingValue<"assessment.plan_suggestion">;
  services: { slug: string; name: string; availability: string; priceCents: number }[];
}

export const ASSESSMENT_DISCLAIMER =
  "This assessment is preliminary and informational. It is based on available public data and your answers, has not been reviewed by a compliance professional, and is not legal advice. It does not determine your legal obligations or identify violations. Confirm requirements with FMCSA, your state, or a qualified professional.";

const label = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function buildAssessmentResult(input: BuildInput, now = new Date()): AssessmentResult {
  const { answers: a, carrier } = input;
  const rec = carrier?.record ?? null;
  const facts = answersToFacts(a, { found: Boolean(rec), registrationStatus: rec?.registrationStatus ?? null });
  const catName = new Map(input.categories.map((c) => [c.key, c.name]));

  const pub = (lbl: string, v: string | number | null | undefined) =>
    ({ label: lbl, value: v === null || v === undefined || v === "" ? null : String(v), provenance: (v === null || v === undefined || v === "" ? "NOT_AVAILABLE" : "PUBLIC_RECORD") as Provenance, source: carrier?.sourceLabel });
  const own = (lbl: string, v: string | number | null | undefined) =>
    ({ label: lbl, value: v === null || v === undefined || v === "" ? null : String(v), provenance: (v === null || v === undefined || v === "" ? "NOT_AVAILABLE" : "CUSTOMER_PROVIDED") as Provenance });

  const company: AssessmentResult["company"] = [own("Company name", a.companyName), own("USDOT number", a.usdotNumber)];
  if (rec) {
    const loc = rec.physicalAddress ? [rec.physicalAddress.city, rec.physicalAddress.state].filter(Boolean).join(", ") : null;
    company.push(
      pub("Legal name (public record)", rec.legalName),
      pub("DBA name", rec.dbaName),
      pub("MC number", rec.mcNumber),
      pub("Location", loc),
      pub("USDOT status", rec.registrationStatus),
      pub("Carrier operation", rec.carrierOperation),
      pub("Operating authority", rec.operatingAuthorityStatus),
      pub("Power units (public record)", rec.powerUnits),
      pub("Drivers (public record)", rec.drivers),
      pub("Last MCS-150 update", rec.mcs150Date),
      pub("Safety rating", rec.safetyRating),
    );
  }
  const cargoLabels = a.cargo.map((k) => CARGO_OPTIONS.find(([key]) => key === k)?.[1] ?? k);
  company.push(
    own("Power units (you told us)", a.powerUnits),
    own("Drivers (you told us)", a.drivers),
    own("Operating area", label(a.operationScope)),
    own("Operation type", a.operationType === "for_hire" ? "For-hire" : label(a.operationType)),
    own("Cargo", cargoLabels.join(", ") || null),
    own("Hazardous materials", label(a.hazmat)),
  );

  const differences: AssessmentResult["differences"] = [];
  if (rec?.powerUnits !== null && rec?.powerUnits !== undefined && rec.powerUnits !== a.powerUnits) {
    differences.push({ field: "Power units", publicValue: String(rec.powerUnits), customerValue: String(a.powerUnits) });
  }
  if (rec?.drivers !== null && rec?.drivers !== undefined && rec.drivers !== a.drivers) {
    differences.push({ field: "Drivers", publicValue: String(rec.drivers), customerValue: String(a.drivers) });
  }

  const results: (AssessmentTopicResult & { priority: boolean })[] = [];
  for (const t of input.topics) {
    if (!evaluateCondition(t.when, facts) && !(t.unsureWhen && evaluateCondition(t.unsureWhen, facts))) continue;
    const unsure = t.unsureWhen ? evaluateCondition(t.unsureWhen, facts) : false;
    results.push({
      categoryKey: t.categoryKey,
      name: catName.get(t.categoryKey) ?? label(t.categoryKey),
      status: unsure ? "needs_information" : "may_apply",
      why: t.why,
      documents: t.documents,
      tasks: t.tasks,
      professionalReview: t.professionalReview,
      priority: t.priorityWhen ? evaluateCondition(t.priorityWhen, facts) : false,
    });
  }
  const strip = ({ priority: _p, ...r }: (typeof results)[number]) => (void _p, r);
  const startHere = results.filter((r) => r.priority).map(strip);
  const topics = results.filter((r) => !r.priority).map(strip);

  const needsInformation: AssessmentResult["needsInformation"] = results
    .filter((r) => r.status === "needs_information")
    .map((r) => ({ topic: r.name, reason: "Some of your answers were \"not sure\", so we can't tell yet whether this applies." }));
  if (a.usdotNumber && !rec) needsInformation.push({ topic: "Public record", reason: "No confirmed public record was used for your USDOT number, so the results rely on your answers only." });
  for (const f of carrier?.unavailableFields ?? []) {
    if (["safetyRating", "insurance", "inspections", "dbaName"].includes(f)) continue; // commonly blank; not a gap
    needsInformation.push({ topic: label(f.replace(/([A-Z])/g, "_$1").toLowerCase()), reason: "Not available from the public data source we used. This is not a sign of a problem." });
  }

  const professionalReview = results.filter((r) => r.professionalReview).map((r) => ({ topic: r.name, reason: "Whether and how this applies depends on details a qualified professional should confirm." }));
  if (a.safetyAuditNotice === "yes") professionalReview.unshift({ topic: "Safety audit notice", reason: "You told us you received an audit notice. Consider getting professional help to prepare." });

  const uniq = (xs: string[]) => [...new Set(xs)];
  const ordered = [...startHere, ...topics];
  const recommendedDocuments = uniq(ordered.flatMap((r) => r.documents)).slice(0, 20);
  const recommendedTasks = uniq(ordered.flatMap((r) => r.tasks)).slice(0, 20);

  // Plan suggestion: settings-driven, never a plan that cannot be bought.
  const buyable = input.plans.filter((p) => p.isPurchasable && p.isVisible);
  const r = input.planRules;
  const wantsPro =
    a.powerUnits >= r.professionalMinVehicles || a.drivers >= r.professionalMinDrivers ||
    (r.professionalIfCdlDrivers && a.cdlDrivers === "yes") || (r.professionalIfHazmat && a.hazmat === "yes");
  const pro = buyable.find((p) => p.key === "professional");
  const starter = buyable.find((p) => p.key === "starter");
  let suggestedPlan: AssessmentResult["suggestedPlan"] = null;
  if (buyable.length === 1) {
    const only = buyable[0]!;
    const larger = a.powerUnits > 1 || a.drivers > 2;
    suggestedPlan = {
      key: only.key, name: only.name,
      reason: larger
        ? "The subscription includes one truck and two drivers. A larger fleet can join the waitlist. Nothing extra is charged until that pricing is set."
        : "One monthly subscription for the software that is available today.",
    };
  } else if (wantsPro && pro) suggestedPlan = { key: pro.key, name: pro.name, reason: "Fits fleets with more than one truck or driver, or CDL drivers, with driver and vehicle tracking." };
  else if (starter) suggestedPlan = { key: starter.key, name: starter.name, reason: "Fits a single-truck owner-operator getting organized." };
  else if (buyable[0]) suggestedPlan = { key: buyable[0].key, name: buyable[0].name, reason: "Available plan." };

  const services = input.services.filter((s) => a.servicesNeeded.includes(s.slug));

  return {
    version: 1,
    generatedAt: now.toISOString(),
    company,
    publicRecord: {
      found: Boolean(rec), source: carrier?.source ?? null, sourceLabel: carrier?.sourceLabel ?? null,
      retrievedAt: carrier?.retrievedAt ?? null, isTestData: carrier?.isTestData ?? false, unavailableFields: carrier?.unavailableFields ?? [],
    },
    differences,
    startHere,
    topics,
    needsInformation,
    professionalReview,
    recommendedDocuments,
    recommendedTasks,
    suggestedPlan,
    services,
    disclaimer: ASSESSMENT_DISCLAIMER,
  };
}

export function rulesetFingerprint(topics: AssessmentTopic[], planRules: unknown): string {
  return createHash("sha256").update(JSON.stringify({ topics, planRules })).digest("hex").slice(0, 16);
}
