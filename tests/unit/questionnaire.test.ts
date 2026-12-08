import { describe, expect, it } from "vitest";
import { answersSchema, isFieldVisible, pruneHidden, validateStep, visibleSteps } from "@/lib/questionnaire";

describe("questionnaire", () => {
  it("shows conditional questions only when relevant", () => {
    expect(isFieldVisible("safetyAuditNotice", { newEntrant: "no" })).toBe(false);
    expect(isFieldVisible("safetyAuditNotice", { newEntrant: "unsure" })).toBe(true);
    expect(isFieldVisible("drugTesting", { cdlDrivers: "no" })).toBe(false);
    expect(isFieldVisible("dqFiles", { drivers: 0 })).toBe(false);
    expect(isFieldVisible("usdotNumber", { hasUsdot: "no" })).toBe(false);
  });

  it("validates a step's visible fields only", () => {
    expect(validateStep("company", { hasUsdot: "no", companyName: "Acme Hauling" })).toEqual({});
    expect(Object.keys(validateStep("company", { hasUsdot: "yes", companyName: "Acme" }))).toEqual(["usdotNumber"]);
    expect(validateStep("company", { hasUsdot: "applying", companyName: "Acme", usdotNumber: null })).toEqual({});
    expect(Object.keys(validateStep("fleet", { powerUnits: -1, drivers: 1, cdlDrivers: "yes" }))).toEqual(["powerUnits"]);
  });

  it("drops answers to hidden questions and infers hazmat from cargo", () => {
    const pruned = pruneHidden({ newEntrant: "no", safetyAuditNotice: "yes", cargo: ["hazmat"], hazmat: "no", hasUsdot: "no", usdotNumber: "123" });
    expect(pruned.safetyAuditNotice).toBeUndefined();
    expect(pruned.hazmat).toBe("yes");
    expect(pruned.usdotNumber).toBeNull();
  });

  it("works without a USDOT number", () => {
    const ok = answersSchema.safeParse({
      companyName: "New Co", usdotNumber: null, hasUsdot: "no", powerUnits: 1, drivers: 1, cdlDrivers: "unsure", operationScope: "unsure",
      operationType: "for_hire", cargo: [], hazmat: "no", newEntrant: "yes", inspectionRecords: "no", maintenanceRecords: "no",
    });
    expect(ok.success).toBe(true);
  });

  it("can hide the optional services step", () => {
    expect(visibleSteps({ showServicesStep: false }).map((s) => s.key)).not.toContain("services");
    expect(visibleSteps({ showServicesStep: true }).map((s) => s.key)).toContain("services");
  });
});
