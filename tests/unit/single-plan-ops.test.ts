import { describe, expect, it } from "vitest";
import {
  decideInbound, diffMonitor, mapCrash, mapInspection, nextClearinghouseDue, storedZip, textPdf,
} from "@/lib/single-plan-ops";

const base = {
  registrationStatus: "Active", operatingAuthorityStatus: "Authorized", mcs150Date: "2024-01-01",
  legalName: "Acme", dbaName: null, powerUnits: 1, drivers: 1, safetyRating: null, insuranceBipd: null,
};

describe("public record diffs", () => {
  it("ignores the first snapshot and blank public fields", () => {
    expect(diffMonitor(null, base)).toEqual([]);
    expect(diffMonitor(base, { ...base, safetyRating: null, legalName: null })).toEqual([]);
  });
  it("reports a real change without treating a missing value as a problem", () => {
    const changes = diffMonitor(base, { ...base, operatingAuthorityStatus: "Not authorized" });
    expect(changes).toEqual([{ field: "operatingAuthorityStatus", label: "Operating authority", previous: "Authorized", current: "Not authorized" }]);
  });
});

describe("FMCSA row mapping", () => {
  it("maps an inspection without inventing a violation", () => {
    expect(mapInspection({ inspection_id: "10", insp_date: "20240102", report_state: "TX", location: "I-10", insp_level_id: "2" })).toMatchObject({
      sourceId: "10", inspectedOn: "2024-01-02", violationCount: null, outOfService: null,
    });
    expect(mapInspection({})).toBeNull();
  });
  it("maps a crash classification from the published flag and does not assign fault", () => {
    const row = mapCrash({ crash_id: "9", report_date: "2024-03-01", federal_recordable: "Y", fatalities: "0", injuries: "1", tow_away: "N", city: "Dallas", state: "TX" });
    expect(row?.classification).toMatch(/federally recordable/);
    expect(row?.classification).not.toMatch(/fault|violation/);
  });
});

describe("clearinghouse deadlines", () => {
  it("calculates nothing until a reviewer validates the rule", () => {
    const completed = new Date("2026-01-15T00:00:00Z");
    expect(nextClearinghouseDue("ANNUAL", completed, false)).toBeNull();
    expect(nextClearinghouseDue("PRE_EMPLOYMENT", completed, true)).toBeNull();
    expect(nextClearinghouseDue("ANNUAL", completed, true)?.toISOString().slice(0, 10)).toBe("2027-01-15");
  });
});

describe("inbound mail", () => {
  it("rejects unknown senders, empty mail, and oversized files", () => {
    expect(decideInbound({ senderAllowed: false, attachmentCount: 1, oversized: false, duplicateMessage: false }).reason).toBe("sender_not_allowed");
    expect(decideInbound({ senderAllowed: true, attachmentCount: 0, oversized: false, duplicateMessage: false }).reason).toBe("no_attachments");
    expect(decideInbound({ senderAllowed: true, attachmentCount: 1, oversized: true, duplicateMessage: false }).reason).toBe("attachment_too_large");
    expect(decideInbound({ senderAllowed: true, attachmentCount: 1, oversized: false, duplicateMessage: false }).accept).toBe(true);
  });
});

describe("exports", () => {
  it("builds a pdf and a zip", () => {
    expect(textPdf(["Hello"]).subarray(0, 5).toString()).toBe("%PDF-");
    const zip = storedZip([{ name: "index.txt", body: Buffer.from("ok") }]);
    expect(zip.subarray(0, 2).toString()).toBe("PK");
  });
});
