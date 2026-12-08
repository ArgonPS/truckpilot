import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { db } from "@/server/db/client";
import { __resetCarrierHealthForTests, lookupCarrier } from "@/server/modules/carriers";
import { __setProviderForTests, enabledProviderNames } from "@/server/providers/fmcsa";
import { emptyCarrierRecord, type CarrierDataProvider, type LookupResult } from "@/server/providers/fmcsa/types";
import { importCarrierCensus } from "@/server/carriers/census-import";
import { clearSettingsCache } from "@/server/settings";

const ENV = { ...process.env };
const connectionString = process.env.DATABASE_URL!;

class FakeProvider implements CarrierDataProvider {
  calls = 0;
  readonly isTestData = false;
  constructor(readonly name: string, readonly label: string, private readonly impl: (dot: string) => Promise<LookupResult> | LookupResult) {}
  async lookupByUsdot(dot: string) {
    this.calls++;
    return this.impl(dot);
  }
}
const found = (source: string, dot: string): LookupResult => ({ status: "found", record: { ...emptyCarrierRecord(dot), legalName: `FROM ${source}` }, source, isTestData: false, retrievedAt: new Date().toISOString(), raw: null });

async function setTuning(v: Partial<{ timeoutMs: number; retries: number; cacheTtlHours: number; perProviderPerMinute: number; circuitFailureThreshold: number; circuitOpenSeconds: number }>) {
  const value = { timeoutMs: 500, retries: 0, cacheTtlHours: 24, perProviderPerMinute: 1000, circuitFailureThreshold: 50, circuitOpenSeconds: 60, ...v };
  await db.systemSetting.upsert({ where: { key: "carriers.tuning" }, update: { value }, create: { key: "carriers.tuning", value } });
  await db.systemSetting.upsert({ where: { key: "carriers.provider_order" }, update: { value: ["local_census", "fmcsa_qc_mobile", "socrata_census", "mock"] }, create: { key: "carriers.provider_order", value: ["local_census", "fmcsa_qc_mobile", "socrata_census", "mock"] } });
  clearSettingsCache();
}
const uniqueDot = () => String(20_000_000 + Math.floor(Math.random() * 9_000_000));

describe("carrier provider chain", () => {
  beforeAll(async () => {
    await setTuning({});
  });
  afterEach(() => {
    process.env = { ...ENV };
    __setProviderForTests("socrata_census", null);
    __setProviderForTests("fmcsa_qc_mobile", null);
    __resetCarrierHealthForTests();
  });
  afterAll(async () => {
    await db.systemSetting.deleteMany({ where: { key: { in: ["carriers.tuning", "carriers.provider_order", "carriers.disabled_providers"] } } });
    clearSettingsCache();
  });

  it("fails over to the next provider when one is unavailable, and logs each attempt", async () => {
    process.env.CARRIER_PROVIDERS = "socrata_census,fmcsa_qc_mobile";
    process.env.FMCSA_WEBKEY = "test-key";
    // Default order: local census → QCMobile → Socrata.
    const down = new FakeProvider("fmcsa_qc_mobile", "QC", () => ({ status: "unavailable", source: "fmcsa_qc_mobile", reason: "upstream_error" }));
    const up = new FakeProvider("socrata_census", "Socrata", (d) => found("socrata_census", d));
    __setProviderForTests("fmcsa_qc_mobile", down);
    __setProviderForTests("socrata_census", up);
    const dot = uniqueDot();
    const r = await lookupCarrier(dot);
    expect(r.status).toBe("found");
    expect(r.source).toBe("socrata_census");
    expect(r.attempts.map((a) => `${a.provider}:${a.outcome}`)).toEqual(["fmcsa_qc_mobile:unavailable", "socrata_census:found"]);
    expect(down.calls).toBe(1);
    const logs = await db.carrierLookupLog.findMany({ where: { usdotNumber: dot } });
    expect(logs.map((l) => l.outcome).sort()).toEqual(["found", "unavailable"]);
  });

  it("serves repeat lookups from cache without calling providers", async () => {
    process.env.CARRIER_PROVIDERS = "socrata_census";
    const p = new FakeProvider("socrata_census", "Socrata", (d) => found("socrata_census", d));
    __setProviderForTests("socrata_census", p);
    const dot = uniqueDot();
    await lookupCarrier(dot);
    const again = await lookupCarrier(dot);
    expect(again.cacheHit).toBe(true);
    expect(p.calls).toBe(1);
    const bypass = await lookupCarrier(dot, { bypassCache: true });
    expect(bypass.cacheHit).toBe(false);
    expect(p.calls).toBe(2);
  });

  it("times out slow providers and retries according to settings", async () => {
    await setTuning({ timeoutMs: 500, retries: 1 });
    process.env.CARRIER_PROVIDERS = "socrata_census";
    const slow = new FakeProvider("socrata_census", "Socrata", () => new Promise<LookupResult>(() => undefined));
    __setProviderForTests("socrata_census", slow);
    const started = Date.now();
    const r = await lookupCarrier(uniqueDot());
    expect(r).toMatchObject({ status: "unavailable", reason: "timeout" });
    expect(slow.calls).toBe(2);
    expect(Date.now() - started).toBeLessThan(4000);
    await setTuning({});
  });

  it("opens the circuit after repeated failures", async () => {
    await setTuning({ circuitFailureThreshold: 2 });
    process.env.CARRIER_PROVIDERS = "socrata_census";
    const down = new FakeProvider("socrata_census", "Socrata", () => ({ status: "unavailable", source: "socrata_census", reason: "upstream_error" }));
    __setProviderForTests("socrata_census", down);
    await lookupCarrier(uniqueDot());
    await lookupCarrier(uniqueDot());
    const third = await lookupCarrier(uniqueDot());
    expect(third).toMatchObject({ status: "unavailable", reason: "circuit_open" });
    expect(down.calls).toBe(2);
    await setTuning({});
  });

  it("reports not_found when no provider knows the carrier, and admins can disable providers", async () => {
    process.env.CARRIER_PROVIDERS = "socrata_census,fmcsa_qc_mobile";
    process.env.FMCSA_WEBKEY = "test-key";
    const a = new FakeProvider("socrata_census", "S", () => ({ status: "not_found", source: "socrata_census", isTestData: false, retrievedAt: new Date().toISOString() }));
    const b = new FakeProvider("fmcsa_qc_mobile", "Q", (d) => found("fmcsa_qc_mobile", d)); // disabled below
    __setProviderForTests("socrata_census", a);
    __setProviderForTests("fmcsa_qc_mobile", b);
    await db.systemSetting.upsert({ where: { key: "carriers.disabled_providers" }, update: { value: ["fmcsa_qc_mobile"] }, create: { key: "carriers.disabled_providers", value: ["fmcsa_qc_mobile"] } });
    clearSettingsCache();
    const r = await lookupCarrier(uniqueDot());
    expect(r.status).toBe("not_found");
    expect(b.calls).toBe(0);
    await db.systemSetting.delete({ where: { key: "carriers.disabled_providers" } });
    clearSettingsCache();
  });

  it("never enables the mock provider in production", () => {
    process.env.CARRIER_PROVIDERS = "mock,socrata_census";
    (process.env as Record<string, string>).NODE_ENV = "production";
    expect(enabledProviderNames()).toEqual(["socrata_census"]);
    delete process.env.CARRIER_PROVIDERS;
    delete process.env.FMCSA_PROVIDER;
    expect(enabledProviderNames()).not.toContain("mock");
  });

  it("returns not_configured when nothing is configured (manual onboarding)", async () => {
    process.env.CARRIER_PROVIDERS = "fmcsa_qc_mobile";
    delete process.env.FMCSA_WEBKEY;
    const r = await lookupCarrier(uniqueDot());
    expect(r).toMatchObject({ status: "unavailable", reason: "not_configured" });
  });
});

describe("local census import", () => {
  const fixture = path.resolve("tests/fixtures/census-sample.csv");
  afterAll(async () => {
    await db.carrierRecord.deleteMany({});
    await db.carrierDatasetImport.deleteMany({});
    process.env = { ...ENV };
  });

  it("imports, then serves lookups from the local copy", async () => {
    const r = await importCarrierCensus({ connectionString, input: createReadStream(fixture), mode: "full", fileName: "fixture.csv", sourcePublishedAt: new Date("2026-12-06T00:00:00Z") });
    expect(r).toMatchObject({ status: "SUCCEEDED", rowsRead: 4, rowsRejected: 1 });
    process.env.CARRIER_PROVIDERS = "local_census";
    const look = await lookupCarrier("1000003", { bypassCache: true });
    expect(look.status).toBe("found");
    if (look.status === "found") {
      expect(look.source).toBe("local_census");
      expect(look.record.carrierOperation).toBe("Intrastate Non-Hazmat");
      expect(look.record.sourceUpdatedAt).toBe("2026-12-06T00:00:00.000Z");
    }
  });

  it("keeps the previous dataset when an import fails validation", async () => {
    const before = await db.carrierRecord.count();
    const empty = await importCarrierCensus({ connectionString, input: Readable.from(["DOT_NUMBER,LEGAL_NAME\nabc,BROKEN\n"]), mode: "full" });
    expect(empty.status).toBe("FAILED");
    const tooSmall = await importCarrierCensus({ connectionString, input: Readable.from(["DOT_NUMBER,LEGAL_NAME\n1000001,ONLY ONE\n"]), mode: "full", minRatio: 0.9 });
    expect(tooSmall.status).toBe("FAILED");
    expect(tooSmall.error).toMatch(/previous dataset kept/);
    expect(await db.carrierRecord.count()).toBe(before);
    const current = await db.carrierDatasetImport.findFirst({ where: { isCurrent: true } });
    expect(current?.status).toBe("SUCCEEDED");
  });

  it("applies incremental updates without deleting other carriers", async () => {
    const before = await db.carrierRecord.count();
    const r = await importCarrierCensus({ connectionString, input: Readable.from(["DOT_NUMBER,LEGAL_NAME,POWER_UNITS\n1000001,EXAMPLE FREIGHT LINES LLC,7\n1000009,NEW CARRIER LLC,1\n"]), mode: "incremental" });
    expect(r.status).toBe("SUCCEEDED");
    expect(await db.carrierRecord.count()).toBe(before + 1);
    expect((await db.carrierRecord.findUnique({ where: { usdotNumber: "1000001" } }))?.powerUnits).toBe(7);
  });
});
