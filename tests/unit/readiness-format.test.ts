import { describe, expect, it } from "vitest";
import { computeReadiness } from "@/lib/readiness";
import { formatCents, parseDollarsToCents, slugify } from "@/lib/format";
import { checkRateLimit } from "@/lib/rate-limit";

describe("computeReadiness", () => {
  it("excludes not-applicable and unknown tasks from the denominator", () => {
    const r = computeReadiness(["COMPLETED", "COMPLETED", "OVERDUE", "NOT_STARTED", "NOT_APPLICABLE", "APPLICABILITY_UNKNOWN"]);
    expect(r).toEqual({ percent: 50, completed: 2, applicable: 4, unknown: 1 });
  });
  it("returns null when nothing applies", () => {
    expect(computeReadiness(["NOT_APPLICABLE"]).percent).toBeNull();
    expect(computeReadiness([]).percent).toBeNull();
  });
});

describe("money formatting", () => {
  it("formats cents as USD", () => {
    expect(formatCents(2900)).toBe("$29");
    expect(formatCents(7950)).toBe("$79.50");
    expect(formatCents(0, { showZeroCents: true })).toBe("$0.00");
  });
  it("parses dollar input to integer cents without float error", () => {
    expect(parseDollarsToCents("29")).toBe(2900);
    expect(parseDollarsToCents("$1,234.5")).toBe(123450);
    expect(parseDollarsToCents("0.29")).toBe(29);
    expect(parseDollarsToCents("19.999")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
  });
});

describe("slugify", () => {
  it("produces url-safe slugs", () => {
    expect(slugify("Example Freight Lines, LLC")).toBe("example-freight-lines-llc");
    expect(slugify("!!!")).toBe("org");
  });
});

describe("rate limiter", () => {
  it("blocks after the limit within a window and resets after", () => {
    const key = `t-${Math.random()}`;
    const now = 1_000_000;
    for (let i = 0; i < 3; i++) expect(checkRateLimit(key, 3, 1000, now).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 1000, now).allowed).toBe(false);
    expect(checkRateLimit(key, 3, 1000, now + 1001).allowed).toBe(true);
  });
});
