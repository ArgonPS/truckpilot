import { describe, expect, it } from "vitest";
import { MockCarrierProvider } from "@/server/providers/fmcsa/mock";
import { normalizeQcCarrier } from "@/server/providers/fmcsa/qcmobile";

describe("mock carrier provider", () => {
  const p = new MockCarrierProvider();
  it("flags all data as test data", async () => {
    const r = await p.lookupByUsdot("1000001");
    expect(r.status).toBe("found");
    if (r.status === "found") expect(r.isTestData).toBe(true);
  });
  it("returns not_found for unknown numbers", async () => {
    expect((await p.lookupByUsdot("42")).status).toBe("not_found");
  });
  it("simulates an outage", async () => {
    expect((await p.lookupByUsdot("1000999")).status).toBe("unavailable");
  });
  it("keeps missing public fields as null rather than inventing values", async () => {
    const r = await p.lookupByUsdot("1000004");
    if (r.status !== "found") throw new Error("expected found");
    expect(r.record.powerUnits).toBeNull();
    expect(r.record.safetyRating).toBeNull();
  });
});

describe("QCMobile normalizer", () => {
  it("maps documented elements and leaves absent ones null", () => {
    const rec = normalizeQcCarrier("123", { legalName: " ACME LLC ", dbaName: "", allowToOperate: "Y", outOfService: "N", phyCity: "Austin", phyState: "TX", totalPowerUnits: 4 });
    expect(rec.legalName).toBe("ACME LLC");
    expect(rec.dbaName).toBeNull();
    expect(rec.allowedToOperate).toBe(true);
    expect(rec.outOfService).toBe(false);
    expect(rec.powerUnits).toBe(4);
    expect(rec.drivers).toBeNull();
    expect(rec.safetyRating).toBeNull();
  });
});
