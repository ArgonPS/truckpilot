import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { lookupCarrier, normalizeUsdot } from "@/server/modules/carriers";

describe("carrier lookup", () => {
  it("normalizes USDOT input", () => {
    expect(normalizeUsdot(" 0001000001 ")).toBe("1000001");
    expect(normalizeUsdot("abc")).toBeNull();
    expect(normalizeUsdot("123456789")).toBeNull();
  });

  it("stores an immutable snapshot and serves cached results", async () => {
    const first = await lookupCarrier("1000002");
    expect(first.status).toBe("found");
    const count = await db.carrierDataSnapshot.count({ where: { usdotNumber: "1000002" } });
    expect(count).toBeGreaterThanOrEqual(1);
    const second = await lookupCarrier("1000002");
    expect(second.status).toBe("found");
    // Served from cache: no new snapshot written.
    expect(await db.carrierDataSnapshot.count({ where: { usdotNumber: "1000002" } })).toBe(count);
    if (second.status === "found") expect(second.isTestData).toBe(true);
  });

  it("reports not found and outages without fabricating data", async () => {
    expect((await lookupCarrier("77777")).status).toBe("not_found");
    expect((await lookupCarrier("1000999")).status).toBe("unavailable");
    expect(await db.carrierDataSnapshot.count({ where: { usdotNumber: { in: ["77777", "1000999"] } } })).toBe(0);
  });
});
