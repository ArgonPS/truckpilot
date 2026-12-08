import { describe, expect, it } from "vitest";
import { buildAssessmentResult, type BuildInput } from "@/server/modules/assessment";
import { SETTINGS } from "@/server/settings";
import { DEFAULT_ASSESSMENT_TOPICS } from "../../prisma/seed-data/assessment-topics";
import { CATEGORIES } from "../../prisma/seed-data/rules";
import { emptyCarrierRecord } from "@/server/providers/fmcsa/types";
import type { Answers } from "@/lib/questionnaire";

const topics = SETTINGS["assessment.topic_map"].schema.parse(DEFAULT_ASSESSMENT_TOPICS);
const base: Answers = {
  companyName: "Acme Hauling", usdotNumber: "1000001", hasUsdot: "yes", powerUnits: 1, drivers: 1, cdlDrivers: "yes",
  operationScope: "interstate", operationType: "for_hire", cargo: ["general"], hazmat: "no", newEntrant: "no",
  dqFiles: "none", drugTesting: "enrolled", inspectionRecords: "yes", maintenanceRecords: "yes", servicesNeeded: ["ucr-registration-assistance"],
};
const input = (a: Partial<Answers> = {}, carrier: BuildInput["carrier"] = null): BuildInput => ({
  answers: { ...base, ...a }, carrier, topics, categories: CATEGORIES,
  plans: [
    { key: "starter", name: "Starter", isPurchasable: true, isVisible: true },
    { key: "professional", name: "Professional", isPurchasable: true, isVisible: true },
    { key: "managed", name: "Managed", isPurchasable: false, isVisible: true },
  ],
  planRules: SETTINGS["assessment.plan_suggestion"].default,
  services: [
    { slug: "ucr-registration-assistance", name: "UCR registration assistance", availability: "COMING_SOON", priceCents: 5900 },
    { slug: "safety-audit-preparation", name: "Safety audit preparation", availability: "COMING_SOON", priceCents: 29900 },
  ],
});

describe("assessment builder", () => {
  it("never uses violation, penalty or guarantee language", () => {
    const text = JSON.stringify(buildAssessmentResult(input({ dqFiles: "none", maintenanceRecords: "no", safetyAuditNotice: "yes", newEntrant: "yes" })));
    // The only mention of violations is the disclaimer saying the assessment does not identify any.
    expect(text.replace(/or identify violations/gi, "")).not.toMatch(/violation|\bfines?\b|penalt|you must|deadline/i);
    expect(text.toLowerCase()).not.toContain("you are in violation");
    expect(text.toLowerCase()).not.toContain("penalty");
    expect(text.toLowerCase()).not.toContain("guarantee");
  });

  it("selects topics from answers and puts self-reported gaps under 'start here'", () => {
    const r = buildAssessmentResult(input());
    const keys = [...r.startHere, ...r.topics].map((t) => t.categoryKey);
    expect(keys).toEqual(expect.arrayContaining(["ucr", "operating_authority", "dq_files", "drug_alcohol", "clearinghouse", "cdl"]));
    expect(keys).not.toContain("hazmat");
    expect(keys).not.toContain("new_entrant");
    expect(r.startHere.map((t) => t.categoryKey)).toContain("dq_files");
    expect(r.topics.every((t) => t.status === "may_apply")).toBe(true);
  });

  it("marks topics as needing information when answers are unsure", () => {
    const r = buildAssessmentResult(input({ operationScope: "unsure", cdlDrivers: "unsure", drugTesting: undefined }));
    const ucr = [...r.startHere, ...r.topics].find((t) => t.categoryKey === "ucr");
    expect(ucr?.status).toBe("needs_information");
    expect(r.needsInformation.length).toBeGreaterThan(0);
  });

  it("labels provenance and reports differences without overwriting", () => {
    const record = { ...emptyCarrierRecord("1000001"), legalName: "ACME HAULING LLC", powerUnits: 3, drivers: null };
    const r = buildAssessmentResult(input({}, { record, source: "mock", sourceLabel: "Test", retrievedAt: new Date().toISOString(), isTestData: true, unavailableFields: ["drivers"] }));
    expect(r.company.find((c) => c.label === "Legal name (public record)")?.provenance).toBe("PUBLIC_RECORD");
    expect(r.company.find((c) => c.label === "Drivers (public record)")?.provenance).toBe("NOT_AVAILABLE");
    expect(r.company.find((c) => c.label === "Power units (you told us)")?.provenance).toBe("CUSTOMER_PROVIDED");
    expect(r.differences).toEqual([{ field: "Power units", publicValue: "3", customerValue: "1" }]);
    expect(r.publicRecord.isTestData).toBe(true);
  });

  it("suggests only purchasable plans and never Managed while it is unavailable", () => {
    expect(buildAssessmentResult(input({ powerUnits: 1, drivers: 1, cdlDrivers: "no" })).suggestedPlan?.key).toBe("starter");
    expect(buildAssessmentResult(input({ powerUnits: 25, drivers: 30 })).suggestedPlan?.key).toBe("professional");
    const noPro = input({ powerUnits: 25 });
    noPro.plans = noPro.plans.map((p) => (p.key === "professional" ? { ...p, isPurchasable: false } : p));
    expect(buildAssessmentResult(noPro).suggestedPlan?.key).toBe("starter");
  });

  it("lists only services the customer selected, with their availability", () => {
    const r = buildAssessmentResult(input());
    expect(r.services).toEqual([expect.objectContaining({ slug: "ucr-registration-assistance", availability: "COMING_SOON" })]);
  });
});
