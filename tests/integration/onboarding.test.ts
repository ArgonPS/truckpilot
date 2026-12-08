import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  assessmentAccessToken, completeAssessment, confirmOnboardingCarrier, getAssessmentForViewer, linkOnboardingToOrganization, lookupForOnboarding,
  newSessionKey, OnboardingIncompleteError, resumeFromToken, saveOnboardingProgress, sendOnboardingRecoveryEmails, setRecoveryConsent,
} from "@/server/modules/onboarding";
import { clearSettingsCache } from "@/server/settings";
import { getDevOutbox } from "@/server/providers/email";
import { makeOrgWithOwner } from "./helpers";
import type { PartialAnswers } from "@/lib/questionnaire";

const fullAnswers: PartialAnswers = {
  companyName: "Example Freight Lines LLC", hasUsdot: "yes", usdotNumber: "1000001", powerUnits: 3, drivers: 4, cdlDrivers: "yes",
  operationScope: "interstate", operationType: "for_hire", cargo: ["general"], hazmat: "no", newEntrant: "no", dqFiles: "partial",
  drugTesting: "enrolled", inspectionRecords: "yes", maintenanceRecords: "partial", servicesNeeded: [],
};

describe("assessment funnel", () => {
  it("runs lookup → confirm → questionnaire → assessment, with funnel events", async () => {
    const key = newSessionKey();
    const look = await lookupForOnboarding(key, "1000001", "visitor-1");
    expect(look.status).toBe("found");
    await confirmOnboardingCarrier(key, true);
    await saveOnboardingProgress(key, { answers: fullAnswers, step: "records" });
    const a = await completeAssessment(key);
    const viewer = await getAssessmentForViewer(a.id, { sessionKey: key });
    expect(viewer?.result.publicRecord.found).toBe(true);
    expect(viewer?.result.publicRecord.isTestData).toBe(true);
    expect(viewer?.result.suggestedPlan?.key).toBe("professional");
    // Idempotent: completing again returns the same assessment.
    expect((await completeAssessment(key)).id).toBe(a.id);
    const r = await db.onboardingResponse.findFirstOrThrow({ where: { sessionKey: key } });
    const events = await db.funnelEvent.findMany({ where: { sessionKey: key } });
    expect(events.map((e) => e.name).sort()).toEqual(["assessment_completed", "assessment_started"]);
    expect(r.completedAt).not.toBeNull();
  });

  it("works without a USDOT number and when the lookup is unavailable", async () => {
    const key = newSessionKey();
    const look = await lookupForOnboarding(key, "1000999");
    expect(look.status).toBe("unavailable");
    // The entered USDOT number is preserved.
    expect((await db.onboardingResponse.findFirstOrThrow({ where: { sessionKey: key } })).usdotNumber).toBe("1000999");
    await saveOnboardingProgress(key, { answers: { ...fullAnswers, usdotNumber: "1000999" }, step: "records" });
    const a = await completeAssessment(key);
    const v = await getAssessmentForViewer(a.id, { sessionKey: key });
    expect(v?.result.publicRecord.found).toBe(false);
    expect(v?.result.needsInformation.some((n) => n.topic === "Public record")).toBe(true);

    const manual = newSessionKey();
    await saveOnboardingProgress(manual, { answers: { ...fullAnswers, hasUsdot: "no", usdotNumber: null }, step: "records" });
    const m = await completeAssessment(manual);
    expect(m.usdotNumber).toBeNull();
  });

  it("does not use a carrier record the visitor did not confirm", async () => {
    const key = newSessionKey();
    await lookupForOnboarding(key, "1000001");
    await saveOnboardingProgress(key, { answers: fullAnswers, step: "records" });
    const a = await completeAssessment(key);
    expect((await getAssessmentForViewer(a.id, { sessionKey: key }))?.result.publicRecord.found).toBe(false);
  });

  it("rejects incomplete answers with field errors", async () => {
    const key = newSessionKey();
    await saveOnboardingProgress(key, { answers: { companyName: "X Co", hasUsdot: "no" }, step: "company" });
    await expect(completeAssessment(key)).rejects.toBeInstanceOf(OnboardingIncompleteError);
  });

  it("only shows results to the same browser, a valid emailed token, or the owning organization", async () => {
    const key = newSessionKey();
    await saveOnboardingProgress(key, { answers: { ...fullAnswers, hasUsdot: "no", usdotNumber: null }, step: "records" });
    const a = await completeAssessment(key);
    expect(await getAssessmentForViewer(a.id, { sessionKey: newSessionKey() })).toBeNull();
    expect(await getAssessmentForViewer(a.id, { token: "forged-token-forged-token-forged" })).toBeNull();
    expect(await getAssessmentForViewer(a.id, { token: assessmentAccessToken(a.id) })).not.toBeNull();
    const { org } = await makeOrgWithOwner("Viewer Org");
    expect(await getAssessmentForViewer(a.id, { organizationIds: [org.id] })).toBeNull();
  });

  it("links the assessment to a new organization and pre-fills the profile with provenance", async () => {
    const key = newSessionKey();
    await lookupForOnboarding(key, "1000001");
    await confirmOnboardingCarrier(key, true);
    await saveOnboardingProgress(key, { answers: fullAnswers, step: "records" });
    const a = await completeAssessment(key);
    const { owner, org } = await makeOrgWithOwner("Example Freight Lines LLC");
    const profile = await linkOnboardingToOrganization(key, owner.id, org.id);
    expect(profile?.legalName).toBe("Example Freight Lines LLC");
    expect(profile?.powerUnits).toBe(3);
    const prov = profile?.fieldProvenance as Record<string, string>;
    expect(prov.legalName).toBe("PUBLIC_RECORD");
    expect(prov.powerUnits).toBe("CUSTOMER_PROVIDED");
    expect((await db.complianceAssessment.findUniqueOrThrow({ where: { id: a.id } })).organizationId).toBe(org.id);
    // Another organization cannot claim it.
    const other = await makeOrgWithOwner("Other");
    expect(await linkOnboardingToOrganization(key, other.owner.id, other.org.id)).toBeNull();
  });

  it("sends one consented recovery email, only when enabled", async () => {
    const key = newSessionKey();
    await saveOnboardingProgress(key, { answers: { companyName: "Paused Co", hasUsdot: "no" }, step: "fleet" });
    const email = `recover-${Date.now()}@example.com`;
    await setRecoveryConsent(key, email);
    await db.onboardingResponse.updateMany({ where: { sessionKey: key }, data: { lastActivityAt: new Date(Date.now() - 30 * 3_600_000) } });
    expect(await sendOnboardingRecoveryEmails()).toMatchObject({ skipped: "disabled" });
    const flags = { carrierLookup: true, checkout: true, onboardingRecoveryEmails: true, consentBanner: true };
    await db.systemSetting.upsert({ where: { key: "features.flags" }, update: { value: flags }, create: { key: "features.flags", value: flags } });
    clearSettingsCache();
    try {
      await sendOnboardingRecoveryEmails();
      await sendOnboardingRecoveryEmails();
      const mails = getDevOutbox().filter((m) => m.to === email);
      expect(mails).toHaveLength(1);
      const token = mails[0].text.match(/token=([A-Za-z0-9_-]+)/)![1];
      expect(await resumeFromToken(token)).toBe(key);
      expect(await resumeFromToken("not-a-real-token")).toBeNull();
      expect(await db.consentRecord.count({ where: { type: "MARKETING_EMAIL", documentVersion: "onboarding-reminder-v1" } })).toBeGreaterThan(0);
    } finally {
      await db.systemSetting.delete({ where: { key: "features.flags" } });
      clearSettingsCache();
    }
  });
});
