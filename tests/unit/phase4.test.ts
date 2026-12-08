import { describe, expect, it } from "vitest";
import { billableExtras, canAddUnit } from "@/lib/fleet-billing";
import { CsvImportError, normalizeDate, parseFleetCsv } from "@/lib/fleet-csv";
import { renderTemplatePdf, toWinAnsi, wrap } from "@/lib/templates/render-pdf";
import { templateBodySchema } from "@/lib/templates/schema";
import { scoreQuiz } from "@/server/modules/academy";
import { autoStatusFor, buildIndexCsv, readinessPercent } from "@/server/modules/audit-prep";
import { buildOutboundUrl, isSafeOutboundUrl } from "@/server/modules/partners";
import { dueNotice } from "@/server/modules/retention";
import { searchTerms } from "@/server/modules/knowledge";
import { planFeatureList } from "@/server/modules/catalog";
import { advertisedFeatures, FEATURE_CATALOG } from "@/config/features";
import { safeHref } from "@/components/content/markdown";
import { DOCUMENT_TEMPLATES } from "../../prisma/seed-data/templates";
import { ACADEMY_COURSES } from "../../prisma/seed-data/academy";

describe("quiz scoring", () => {
  const qs = [
    { id: "a", prompt: "?", options: ["x", "y"], correctIndex: 1, explanation: "" },
    { id: "b", prompt: "?", options: ["x", "y", "z"], correctIndex: 0, explanation: "" },
  ];
  it("scores percent correct and treats missing answers as wrong", () => {
    expect(scoreQuiz(qs, { a: 1, b: 0 }).score).toBe(100);
    expect(scoreQuiz(qs, { a: 1 }).score).toBe(50);
    expect(scoreQuiz(qs, { a: 0, b: 2 }).score).toBe(0);
  });
  it("every seeded quiz has a valid answer index", () => {
    for (const c of ACADEMY_COURSES) for (const m of c.modules) for (const q of m.quiz?.questions ?? []) expect(q.correctIndex).toBeLessThan(q.options.length);
  });
});

describe("fleet-size billing rules", () => {
  const billable = { included: 1, max: 10, billable: true, granted: 0 };
  const fixed = { included: 2, max: null, billable: false, granted: 1 };
  it("bills extras above the included number up to the max", () => {
    expect(canAddUnit(billable, 0)).toEqual({ allowed: true, billableExtra: false });
    expect(canAddUnit(billable, 1)).toEqual({ allowed: true, billableExtra: true });
    expect(canAddUnit(billable, 10)).toEqual({ allowed: false, reason: "max", limit: 10 });
    expect(billableExtras(billable, 4)).toBe(3);
    expect(billableExtras(billable, 25)).toBe(9);
  });
  it("without a per-unit price the limit is included plus granted", () => {
    expect(canAddUnit(fixed, 2).allowed).toBe(true);
    expect(canAddUnit(fixed, 3)).toEqual({ allowed: false, reason: "included", limit: 3 });
    expect(billableExtras(fixed, 9)).toBe(0);
  });
});

describe("CSV import parsing", () => {
  it("matches loose headers and normalizes values", () => {
    const r = parseFleetCsv("drivers", "First Name,LAST_NAME,License class,Medical card expiration,Employment status\nJane,Doe,non-cdl,03/04/2027,Owner Operator\n");
    expect(r.rows[0]).toEqual({ firstName: "Jane", lastName: "Doe", licenseClass: "NON_CDL", medicalCertExpiresOn: "2027-03-04", employmentStatus: "OWNER_OPERATOR" });
  });
  it("maps vehicle types and reports ignored columns", () => {
    const r = parseFleetCsv("vehicles", "Type,Unit,Color\nTractor,12,red\nTrailer,T1,white\n");
    expect(r.rows.map((x) => x.type)).toEqual(["TRACTOR", "TRAILER"]);
    expect(r.ignoredColumns).toEqual(["Color"]);
  });
  it("refuses SSN or license number columns and missing required columns", () => {
    expect(() => parseFleetCsv("drivers", "First name,Last name,SSN\na,b,1\n")).toThrow(CsvImportError);
    expect(() => parseFleetCsv("drivers", "First name,License number\na,1\n")).toThrow(/Social Security/);
    expect(() => parseFleetCsv("vehicles", "Unit\n1\n")).toThrow(/type/);
  });
  it("normalizes US dates only", () => {
    expect(normalizeDate("1/2/2026")).toBe("2026-01-02");
    expect(normalizeDate("2026-01-02")).toBe("2026-01-02");
  });
});

describe("audit preparation helpers", () => {
  const today = new Date("2026-12-08T00:00:00Z");
  const doc = (o: object) => ({ id: "d", category: "INSURANCE", driverId: null, vehicleId: null, dqItemKey: null, status: "ACTIVE", expiresOn: null, createdAt: today, ...o });
  it("derives status from the document", () => {
    expect(autoStatusFor(null, true, today)).toBe("MISSING");
    expect(autoStatusFor(doc({ status: "PENDING_SCAN" }), true, today)).toBe("PENDING");
    expect(autoStatusFor(doc({ expiresOn: new Date("2026-12-01") }), true, today)).toBe("EXPIRED");
    expect(autoStatusFor(doc({ expiresOn: new Date("2026-12-01") }), false, today)).toBe("MET");
  });
  it("readiness counts on-file and not-applicable items only", () => {
    expect(readinessPercent([{ autoStatus: "MET", manualStatus: null }, { autoStatus: "MISSING", manualStatus: "NOT_APPLICABLE" }, { autoStatus: "EXPIRED", manualStatus: null }, { autoStatus: "MISSING", manualStatus: null }])).toBe(50);
    expect(readinessPercent([])).toBe(0);
  });
  it("index CSV neutralizes spreadsheet formulas", () => {
    const csv = buildIndexCsv([{ section: "S", subject: null, label: "=HYPERLINK(1)", status: "MET", note: "a,b", title: null, expiresOn: null, path: null }]);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain('"a,b"');
    expect(csv).toContain("Company");
  });
});

describe("partner links", () => {
  it("only https links without credentials are allowed", () => {
    expect(isSafeOutboundUrl("https://partner.test/a")).toBe(true);
    expect(isSafeOutboundUrl("http://partner.test/a")).toBe(false);
    expect(isSafeOutboundUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeOutboundUrl("https://u:p@partner.test/")).toBe(false);
  });
  it("puts only the opaque click token in the tracking link", () => {
    expect(buildOutboundUrl({ applicationUrl: "https://p.test", trackingUrlTemplate: "https://p.test/r?sub={click_id}" }, "tok_1")).toBe("https://p.test/r?sub=tok_1");
    expect(buildOutboundUrl({ applicationUrl: "https://p.test/apply", trackingUrlTemplate: null }, "tok")).toBe("https://p.test/apply");
  });
});

describe("retention notices", () => {
  const del = new Date("2027-01-31T00:00:00Z");
  it("sends each notice once, the earliest unsent threshold first", () => {
    expect(dueNotice(del, [30, 7], [], new Date("2026-12-01T00:00:00Z"))).toBeNull();
    expect(dueNotice(del, [30, 7], [], new Date("2027-01-02T00:00:00Z"))).toBe(30);
    expect(dueNotice(del, [30, 7], [30], new Date("2027-01-10T00:00:00Z"))).toBeNull();
    expect(dueNotice(del, [30, 7], [30], new Date("2027-01-25T00:00:00Z"))).toBe(7);
    expect(dueNotice(del, [30, 7], [], new Date("2027-01-28T00:00:00Z"))).toBe(7);
  });
});

describe("pricing and content safety", () => {
  it("plan bullets come only from the feature catalogue", () => {
    const list = planFeatureList({ includedVehicles: 1, includedDrivers: 1, extraVehicleCents: 900, extraDriverCents: 0, maxVehicles: null, maxDrivers: 5, entitlements: [{ key: "feature.academy", enabled: true }, { key: "feature.unknown", enabled: true }, { key: "feature.templates", enabled: false }] } as never);
    expect(list.some((l) => /Training academy/.test(l))).toBe(true);
    expect(list.some((l) => /unknown|template/i.test(l))).toBe(false);
    expect(list).toContain("Up to 5 drivers");
    expect(advertisedFeatures(["feature.unknown"])).toEqual([]);
    expect(new Set(FEATURE_CATALOG.map((f) => f.key)).size).toBe(FEATURE_CATALOG.length);
  });
  it("markdown links allow only https, mailto and relative URLs", () => {
    expect(safeHref("https://www.ecfr.gov/")).toBe("https://www.ecfr.gov/");
    expect(safeHref("/help-center")).toBe("/help-center");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.test")).toBeNull();
  });
  it("search terms are sanitized for tsquery", () => {
    expect(searchTerms("How do I add a driver's & (vehicle)?!")).toEqual(["how", "do", "add", "driver", "vehicle"]);
    expect(searchTerms("!!!")).toEqual([]);
  });
});

describe("template PDFs", () => {
  it("every seeded template is valid and renders", async () => {
    for (const t of DOCUMENT_TEMPLATES) {
      const bytes = await renderTemplatePdf({ title: t.title, body: templateBodySchema.parse(t.body), brand: "TruckPilot Pro" });
      expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    }
  });
  it("text is made encodable and wrapped", () => {
    expect(toWinAnsi("“Quote” — ok…")).toBe('"Quote" - ok...');
    expect(toWinAnsi("emoji 🚚")).toBe("emoji ");
  });
  it("wrap splits long text", async () => {
    const { PDFDocument, StandardFonts } = await import("pdf-lib");
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    expect(wrap("word ".repeat(100), font, 10, 200).length).toBeGreaterThan(3);
  });
});
