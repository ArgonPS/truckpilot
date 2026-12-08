import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { clearSettingsCache, getSetting, SETTINGS, updateSetting } from "@/server/settings";
import { persistAttribution, recordFunnelEvent } from "@/server/modules/funnel";
import { parseConsent, type Touch } from "@/lib/attribution";
import { makeOrgWithOwner, makeStaff } from "./helpers";

const touch = (over: Partial<Touch> = {}): Touch => ({
  utmSource: "google", utmMedium: "cpc", utmCampaign: "dot-compliance", utmTerm: undefined, utmContent: undefined,
  gclid: "test-gclid-123", landingPath: "/", at: new Date().toISOString(), ...over,
});

describe("admin settings", () => {
  afterAll(async () => {
    await db.systemSetting.deleteMany({ where: { key: "carriers.disabled_providers" } });
    clearSettingsCache();
  });

  it("validates values, requires the settings permission and writes an audit log", async () => {
    const admin = await makeStaff("SUPER_ADMIN");
    const support = await makeStaff("SUPPORT_AGENT");
    await expect(updateSetting(support, "carriers.disabled_providers", ["socrata_census"])).rejects.toThrow();
    await expect(updateSetting(admin, "carriers.disabled_providers", ["not_a_provider"])).rejects.toThrow();
    await expect(updateSetting(admin, "carriers.tuning", { timeoutMs: 10 })).rejects.toThrow();

    await updateSetting(admin, "carriers.disabled_providers", ["socrata_census"]);
    expect(await getSetting("carriers.disabled_providers")).toEqual(["socrata_census"]);
    const audit = await db.auditLog.findFirst({ where: { action: "admin.setting.update", targetId: "carriers.disabled_providers", actorId: admin.userId } });
    expect(audit).not.toBeNull();
  });

  it("falls back to defaults when nothing is stored", async () => {
    await db.systemSetting.deleteMany({ where: { key: "questionnaire.settings" } });
    clearSettingsCache();
    expect(await getSetting("questionnaire.settings")).toEqual(SETTINGS["questionnaire.settings"].default);
  });
});

describe("attribution and funnel events", () => {
  it("stores the click ID only with ad-measurement consent", async () => {
    const { org, owner } = await makeOrgWithOwner();
    const noAds = { visitorKey: `v-${randomUUID()}`, firstTouch: touch(), lastTouch: touch({ utmCampaign: "retarget" }), consent: parseConsent("v1.a1.m0") };
    await persistAttribution({ organizationId: org.id, userId: owner.id }, noAds);
    const rows = await db.marketingAttribution.findMany({ where: { visitorKey: noAds.visitorKey } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.gclid === null)).toBe(true);
    expect(rows.find((r) => r.touch === "last")?.utmCampaign).toBe("retarget");

    const withAds = { ...noAds, visitorKey: `v-${randomUUID()}`, consent: parseConsent("v1.a1.m1") };
    await persistAttribution({ organizationId: org.id }, withAds);
    const adRows = await db.marketingAttribution.findMany({ where: { visitorKey: withAds.visitorKey } });
    expect(adRows.every((r) => r.gclid === "test-gclid-123")).toBe(true);
  });

  it("does nothing without a visitor key and deduplicates funnel events", async () => {
    await persistAttribution({}, { visitorKey: null, firstTouch: touch(), lastTouch: null, consent: parseConsent(null) });
    const dedupeKey = `test:${randomUUID()}`;
    expect(await recordFunnelEvent({ name: "first_payment", dedupeKey, valueCents: 4900, currency: "usd" })).toBe(true);
    expect(await recordFunnelEvent({ name: "first_payment", dedupeKey, valueCents: 4900, currency: "usd" })).toBe(false);
    expect(await db.funnelEvent.count({ where: { dedupeKey } })).toBe(1);
  });
});
