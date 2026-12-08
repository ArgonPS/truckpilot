import { describe, expect, it } from "vitest";
import { censusRowToCarrierRecord, normalizeCensusRow, parseCensusDate } from "@/server/providers/fmcsa/census";

const row = {
  DOT_NUMBER: "0001000001", LEGAL_NAME: " EXAMPLE FREIGHT LINES LLC ", DBA_NAME: "", CARRIER_OPERATION: "A", HM_IND: "N",
  PHY_STREET: "100 SAMPLE RD", PHY_CITY: "SPRINGFIELD", PHY_STATE: "IL", PHY_ZIP: "62701", PHY_COUNTRY: "US",
  CARRIER_MAILING_CITY: "SPRINGFIELD", CARRIER_MAILING_STATE: "IL", PHONE: "5550100001", EMAIL_ADDRESS: "owner@example.com",
  COMPANY_OFFICER_1: "PERSON NAME", MCS150_DATE: "20250630", POWER_UNITS: "3", TOTAL_DRIVERS: "4", CLASSDEF: "AUTHORIZED FOR HIRE;PRIVATE PROPERTY",
  STATUS_CODE: "A", DOCKET1PREFIX: "MC", DOCKET1: "0900001", CRGO_GENFREIGHT: "X", CRGO_COLDFOOD: "", SAFETY_RATING: "S", SAFETY_RATING_DATE: "2024-03-01",
};

describe("census normalization", () => {
  it("maps census columns and never reads personal fields", () => {
    const r = normalizeCensusRow(row)!;
    expect(r.usdotNumber).toBe("1000001");
    expect(r.legalName).toBe("EXAMPLE FREIGHT LINES LLC");
    expect(r.dbaName).toBeNull();
    expect(r.mcNumbers).toEqual(["MC900001"]);
    expect(r.cargo).toEqual(["General freight"]);
    expect(r.hazmat).toBe(false);
    expect(r.mcs150Date?.toISOString().slice(0, 10)).toBe("2025-06-30");
    const serialized = JSON.stringify(r);
    expect(serialized).not.toContain("owner@example.com");
    expect(serialized).not.toContain("PERSON NAME");
    expect(serialized).not.toContain("5550100001");
  });

  it("rejects rows without a valid USDOT number", () => {
    expect(normalizeCensusRow({ DOT_NUMBER: "abc" })).toBeNull();
    expect(normalizeCensusRow({ DOT_NUMBER: "123456789" })).toBeNull();
    expect(normalizeCensusRow({})).toBeNull();
  });

  it("converts to a carrier record with labels and leaves census-absent fields null", () => {
    const rec = censusRowToCarrierRecord(normalizeCensusRow(row)!, "2026-12-06T00:00:00.000Z");
    expect(rec.carrierOperation).toBe("Interstate");
    expect(rec.registrationStatus).toBe("Active");
    expect(rec.safetyRating).toBe("Satisfactory");
    expect(rec.operationClassification).toEqual(["Authorized For Hire", "Private Property"]);
    expect(rec.mailingAddress?.street).toBeNull();
    // Not in the census: must stay unknown rather than inferred.
    expect(rec.operatingAuthorityStatus).toBeNull();
    expect(rec.insurance).toBeNull();
    expect(rec.inspections).toBeNull();
    expect(rec.sourceUpdatedAt).toBe("2026-12-06T00:00:00.000Z");
  });

  it("parses the date formats seen in census exports", () => {
    expect(parseCensusDate("20240115")?.toISOString().slice(0, 10)).toBe("2024-01-15");
    expect(parseCensusDate("2024-01-15T00:00:00.000")?.toISOString().slice(0, 10)).toBe("2024-01-15");
    expect(parseCensusDate("01/15/2024")?.toISOString().slice(0, 10)).toBe("2024-01-15");
    expect(parseCensusDate("15-JAN-24")?.toISOString().slice(0, 10)).toBe("2024-01-15");
    expect(parseCensusDate("2024-02-31")).toBeNull();
    expect(parseCensusDate("")).toBeNull();
  });
});
