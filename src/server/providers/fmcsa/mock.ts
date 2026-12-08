import type { CarrierDataProvider, CarrierRecord, LookupResult } from "./types";

/**
 * Development/test provider. Every response is flagged isTestData=true and the UI shows a
 * "TEST DATA" badge. These are fictitious carriers, not real companies.
 */
const MOCK_CARRIERS: Record<string, CarrierRecord> = {
  "1000001": {
    usdotNumber: "1000001", legalName: "Example Freight Lines LLC", dbaName: null, mcNumber: "MC-900001",
    physicalAddress: { street: "100 Sample Rd", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
    phone: "(555) 010-0001", carrierOperation: "Interstate", allowedToOperate: true, outOfService: false, outOfServiceDate: null,
    operatingAuthorityStatus: "Authorized for Property", powerUnits: 3, drivers: 4, safetyRating: null, safetyRatingDate: null,
    inspections: { vehicle: 2, driver: 3, hazmat: 0 },
  },
  "1000002": {
    usdotNumber: "1000002", legalName: "Demo Owner Operator Trucking", dbaName: "Demo Hauling", mcNumber: "MC-900002",
    physicalAddress: { street: null, city: "Dallas", state: "TX", postalCode: "75201", country: "US" },
    phone: null, carrierOperation: "Interstate", allowedToOperate: true, outOfService: false, outOfServiceDate: null,
    operatingAuthorityStatus: "Authorized for Property", powerUnits: 1, drivers: 1, safetyRating: null, safetyRatingDate: null,
    inspections: null,
  },
  "1000003": {
    usdotNumber: "1000003", legalName: "Sample Regional Transport Inc", dbaName: null, mcNumber: null,
    physicalAddress: { street: "5 Test Ave", city: "Columbus", state: "OH", postalCode: "43004", country: "US" },
    phone: null, carrierOperation: "Intrastate Non-Hazmat", allowedToOperate: true, outOfService: false, outOfServiceDate: null,
    operatingAuthorityStatus: null, powerUnits: 12, drivers: 14, safetyRating: "Satisfactory", safetyRatingDate: "2024-03-01",
    inspections: { vehicle: 18, driver: 22, hazmat: 0 },
  },
  "1000004": {
    usdotNumber: "1000004", legalName: "Placeholder New Carrier LLC", dbaName: null, mcNumber: null,
    physicalAddress: { street: null, city: "Atlanta", state: "GA", postalCode: null, country: "US" },
    phone: null, carrierOperation: null, allowedToOperate: null, outOfService: null, outOfServiceDate: null,
    operatingAuthorityStatus: null, powerUnits: null, drivers: null, safetyRating: null, safetyRatingDate: null, inspections: null,
  },
};

export class MockCarrierProvider implements CarrierDataProvider {
  readonly name = "mock";
  readonly isTestData = true;
  async lookupByUsdot(usdotNumber: string): Promise<LookupResult> {
    const retrievedAt = new Date().toISOString();
    if (usdotNumber === "1000999") return { status: "unavailable", source: this.name, reason: "upstream_error" };
    const record = MOCK_CARRIERS[usdotNumber];
    if (!record) return { status: "not_found", source: this.name, isTestData: true, retrievedAt };
    return { status: "found", record, source: this.name, isTestData: true, retrievedAt, raw: { mock: true } };
  }
}
