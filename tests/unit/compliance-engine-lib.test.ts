import { describe, expect, it } from "vitest";
import { evaluateTri, factsUsed } from "@/lib/compliance/conditions";
import { computeDeadline, nextRecurrence } from "@/lib/compliance/deadlines";
import { addPeriod, daysBetween, endOfMonth, isoDate, parseIsoDate, todayIn } from "@/lib/compliance/dates";
import { normalizeFactInput } from "@/lib/compliance/facts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("tri-state applicability", () => {
  const interstate = { fact: "operation.interstate", op: "eq", value: true };
  it("returns true/false when facts are known and null (unknown) when they are missing", () => {
    expect(evaluateTri(interstate, { "operation.interstate": true })).toBe(true);
    expect(evaluateTri(interstate, { "operation.interstate": false })).toBe(false);
    expect(evaluateTri(interstate, {})).toBeNull();
  });
  it("short-circuits all/any correctly with unknowns", () => {
    const hazmat = { fact: "operation.hazmat", op: "eq", value: true };
    // false AND unknown = false (known not to apply); true AND unknown = unknown
    expect(evaluateTri({ all: [interstate, hazmat] }, { "operation.interstate": false })).toBe(false);
    expect(evaluateTri({ all: [interstate, hazmat] }, { "operation.interstate": true })).toBeNull();
    // true OR unknown = true; false OR unknown = unknown
    expect(evaluateTri({ any: [interstate, hazmat] }, { "operation.interstate": true })).toBe(true);
    expect(evaluateTri({ any: [interstate, hazmat] }, { "operation.interstate": false })).toBeNull();
    expect(evaluateTri({ not: interstate }, {})).toBeNull();
    expect(evaluateTri({ always: true }, {})).toBe(true);
  });
  it("supports comparison operators and lists the facts used", () => {
    expect(evaluateTri({ fact: "fleet.gvwr", op: "gte", value: 10001 }, { "fleet.gvwr": 26000 })).toBe(true);
    expect(evaluateTri({ fact: "x", op: "in", value: ["a", "b"] }, { x: "c" })).toBe(false);
    expect(evaluateTri({ fact: "x", op: "exists" }, {})).toBe(false);
    expect([...factsUsed({ all: [interstate, { not: { fact: "operation.hazmat", op: "eq", value: true } }] })].sort()).toEqual(["operation.hazmat", "operation.interstate"]);
  });
  it("treats malformed conditions as unknown, never as applicable", () => {
    expect(evaluateTri({ nonsense: 1 }, { a: 1 })).toBeNull();
    expect(evaluateTri(null, {})).toBeNull();
  });
});

describe("dates", () => {
  it("adds months clamping to month end and counts days", () => {
    expect(isoDate(addPeriod(d("2026-01-31"), { months: 1 }))).toBe("2026-02-28");
    expect(isoDate(addPeriod(d("2024-02-29"), { years: 1 }))).toBe("2025-02-28");
    expect(isoDate(endOfMonth(2028, 1))).toBe("2028-02-29");
    expect(daysBetween(d("2026-12-01"), d("2026-12-31"))).toBe(30);
  });
  it("parses only valid ISO dates", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("12/08/2026")).toBeNull();
    expect(isoDate(parseIsoDate("2026-12-08")!)).toBe("2026-12-08");
  });
  it("computes today in the organization's time zone", () => {
    const instant = new Date("2026-12-09T03:00:00Z"); // still Dec 8 in Chicago
    expect(isoDate(todayIn("America/Chicago", instant))).toBe("2026-12-08");
    expect(isoDate(todayIn("UTC", instant))).toBe("2026-12-09");
  });
});

describe("deadline calculation", () => {
  const today = d("2026-12-08");
  it("never invents a date when the anchor is missing", () => {
    expect(computeDeadline({ type: "anchor_field", field: "driver.medicalCertExpiresOn" }, {}, today)).toEqual({ kind: "missing", field: "driver.medicalCertExpiresOn" });
    expect(computeDeadline({ type: "none" }, {}, today)).toEqual({ kind: "once" });
  });
  it("uses anchor dates and offsets", () => {
    const r = computeDeadline({ type: "anchor_offset", field: "driver.lastMvrReviewOn", offset: { months: 12 } }, { "driver.lastMvrReviewOn": "2026-03-15" }, today);
    expect(r.kind === "due" && isoDate(r.dueOn)).toBe("2027-03-15");
  });
  it("rolls annual fixed dates to next year once passed", () => {
    const r = computeDeadline({ type: "annual_fixed", month: 6, day: 30 }, {}, today);
    expect(r.kind === "due" && isoDate(r.dueOn)).toBe("2027-06-30");
  });
  it("computes quarterly due dates at the end of the month after the quarter", () => {
    const r = computeDeadline({ type: "quarterly_following_month_end" }, {}, today);
    expect(r).toMatchObject({ kind: "due", periodKey: "2026-Q4" });
    expect(r.kind === "due" && isoDate(r.dueOn)).toBe("2027-01-31");
    const r2 = computeDeadline({ type: "quarterly_following_month_end" }, {}, d("2027-02-01"));
    expect(r2.kind === "due" && isoDate(r2.dueOn)).toBe("2027-04-30");
  });
  it("schedules the biennial MCS-150 update by USDOT digits", () => {
    // last digit 3 → March; next-to-last 2 (even) → even years
    const r = computeDeadline({ type: "usdot_digit_schedule" }, { "profile.usdotNumber": "1000023" }, today);
    expect(r.kind === "due" && isoDate(r.dueOn)).toBe("2028-03-31");
    // last digit 0 → October; next-to-last 1 (odd) → odd years
    const r2 = computeDeadline({ type: "usdot_digit_schedule" }, { "profile.usdotNumber": "1000010" }, today);
    expect(r2.kind === "due" && isoDate(r2.dueOn)).toBe("2027-10-31");
    // a due date later this year is kept
    const r3 = computeDeadline({ type: "usdot_digit_schedule" }, { "profile.usdotNumber": "1000002" }, d("2026-01-10"));
    expect(r3.kind === "due" && isoDate(r3.dueOn)).toBe("2026-02-28");
    expect(computeDeadline({ type: "usdot_digit_schedule" }, {}, today)).toEqual({ kind: "missing", field: "profile.usdotNumber" });
  });
  it("computes the next occurrence of recurring tasks", () => {
    expect(isoDate(nextRecurrence(d("2026-11-30"), { every: { months: 3 } })!)).toBe("2027-02-28");
    expect(nextRecurrence(d("2026-11-30"), null)).toBeNull();
    expect(nextRecurrence(d("2026-11-30"), { every: {} })).toBeNull();
  });
});

describe("compliance profile input", () => {
  it("stores yes/no/dates and drops 'not sure' so the fact stays unknown", () => {
    expect(normalizeFactInput({ "operation.interstate": "yes", "operation.hazmat": "unknown", "operation.forHire": "no", "org.insuranceExpiresOn": "2027-01-01", "profile.authorityGrantedOn": "garbage", "evil.key": "yes" }))
      .toEqual({ "operation.interstate": true, "operation.forHire": false, "org.insuranceExpiresOn": "2027-01-01" });
  });
});
