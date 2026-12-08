import { describe, expect, it } from "vitest";
import { SocrataCensusProvider } from "@/server/providers/fmcsa/socrata";

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as typeof fetch;
  return { f, calls };
}

describe("Socrata census provider", () => {
  it("queries by USDOT with an app token and only non-personal columns", async () => {
    const { f, calls } = fakeFetch(() => Response.json([{ dot_number: "2247289", legal_name: "SAMPLE LLC", status_code: "A", carrier_operation: "C", power_units: "2" }]));
    const p = new SocrataCensusProvider("token-123", "https://data.example.gov", f);
    const r = await p.lookupByUsdot("2247289");
    expect(r.status).toBe("found");
    if (r.status === "found") {
      expect(r.isTestData).toBe(false);
      expect(r.record.carrierOperation).toBe("Intrastate Non-Hazmat");
      expect(r.record.powerUnits).toBe(2);
    }
    const url = decodeURIComponent(calls[0].url);
    expect(url).toContain("/resource/az4n-8mr2.json");
    expect(new URL(calls[0].url).searchParams.get("$where")).toBe("dot_number = 2247289");
    expect(url).not.toMatch(/email_address|company_officer|cell_phone/);
    expect((calls[0].init?.headers as Record<string, string>)["X-App-Token"]).toBe("token-123");
  });

  it("returns not_found for an empty result", async () => {
    const { f } = fakeFetch(() => Response.json([]));
    expect((await new SocrataCensusProvider(undefined, "https://x.test", f).lookupByUsdot("1")).status).toBe("not_found");
  });

  it("maps throttling, upstream errors and timeouts to unavailable", async () => {
    const rl = await new SocrataCensusProvider(undefined, "https://x.test", fakeFetch(() => new Response("", { status: 429, headers: { "retry-after": "30" } })).f).lookupByUsdot("1");
    expect(rl).toMatchObject({ status: "unavailable", reason: "rate_limited", retryAfterSeconds: 30 });
    const err = await new SocrataCensusProvider(undefined, "https://x.test", fakeFetch(() => new Response("", { status: 503 })).f).lookupByUsdot("1");
    expect(err).toMatchObject({ status: "unavailable", reason: "upstream_error" });
    const abort = await new SocrataCensusProvider(undefined, "https://x.test", fakeFetch(() => { throw Object.assign(new Error("aborted"), { name: "AbortError" }); }).f).lookupByUsdot("1");
    expect(abort).toMatchObject({ status: "unavailable", reason: "timeout" });
  });
});
