import type { CarrierRecord } from "./types";
import { emptyCarrierRecord } from "./types";

/**
 * FMCSA Company Census (data.transportation.gov dataset az4n-8mr2) normalization, shared by the
 * Socrata live provider and the bulk CSV importer.
 *
 * Personal-information columns are never read: company_officer_1/2, email_address, phone, cell_phone, fax.
 */
export const CENSUS_DATASET_ID = "az4n-8mr2";
export const CENSUS_EXCLUDED_COLUMNS = ["company_officer_1", "company_officer_2", "email_address", "phone", "cell_phone", "fax"] as const;

const CARGO_LABELS: Record<string, string> = {
  crgo_genfreight: "General freight", crgo_household: "Household goods", crgo_metalsheet: "Metal: sheets, coils, rolls",
  crgo_motoveh: "Motor vehicles", crgo_drivetow: "Drive/tow away", crgo_logpole: "Logs, poles, beams, lumber",
  crgo_bldgmat: "Building materials", crgo_mobilehome: "Mobile homes", crgo_machlrg: "Machinery, large objects",
  crgo_produce: "Fresh produce", crgo_liqgas: "Liquids/gases", crgo_intermodal: "Intermodal containers",
  crgo_passengers: "Passengers", crgo_oilfield: "Oilfield equipment", crgo_livestock: "Livestock",
  crgo_grainfeed: "Grain, feed, hay", crgo_coalcoke: "Coal/coke", crgo_meat: "Meat", crgo_garbage: "Garbage/refuse",
  crgo_usmail: "US mail", crgo_chem: "Chemicals", crgo_drybulk: "Commodities dry bulk", crgo_coldfood: "Refrigerated food",
  crgo_beverages: "Beverages", crgo_paperprod: "Paper products", crgo_utility: "Utilities", crgo_farmsupp: "Agricultural/farm supplies",
  crgo_construct: "Construction", crgo_waterwell: "Water well",
};

const OPERATION_LABELS: Record<string, string> = { A: "Interstate", B: "Intrastate Hazmat", C: "Intrastate Non-Hazmat" };
const STATUS_LABELS: Record<string, string> = { A: "Active", I: "Inactive" };
const SAFETY_LABELS: Record<string, string> = { S: "Satisfactory", C: "Conditional", U: "Unsatisfactory" };

/** Row of the local carrier_records table (camelCase, as Prisma returns it). */
export interface CensusDbRow {
  usdotNumber: string;
  legalName: string | null;
  dbaName: string | null;
  mcNumbers: string[];
  statusCode: string | null;
  carrierOperation: string | null;
  classification: string | null;
  phyStreet: string | null;
  phyCity: string | null;
  phyState: string | null;
  phyZip: string | null;
  phyCountry: string | null;
  mailCity: string | null;
  mailState: string | null;
  mailZip: string | null;
  mailCountry: string | null;
  powerUnits: number | null;
  trucks: number | null;
  totalDrivers: number | null;
  totalCdl: number | null;
  hazmat: boolean | null;
  cargo: string[];
  mcs150Date: Date | null;
  mcs150Mileage: number | null;
  mcs150MileageYear: number | null;
  addDate: Date | null;
  safetyRating: string | null;
  safetyRatingDate: Date | null;
}

const s = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t ? t : null;
};
const int = (v: unknown): number | null => {
  const t = s(v);
  if (!t) return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) && Number.isInteger(n) && n >= 0 && n < 2_147_483_647 ? n : null;
};
const flag = (v: unknown): boolean | null => {
  const t = s(v)?.toUpperCase();
  return t === "X" || t === "Y" || t === "TRUE" || t === "1" ? true : t === "N" || t === "FALSE" || t === "0" ? false : null;
};

/** Parses census dates: "20240115", "2024-01-15", "2024-01-15T00:00:00.000", "01/15/2024", "15-JAN-24". */
export function parseCensusDate(v: unknown): Date | null {
  const t = s(v);
  if (!t) return null;
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(t);
  if (m) return utc(+m[1], +m[2], +m[3]);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return utc(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return utc(+m[3], +m[1], +m[2]);
  m = /^(\d{1,2})-([A-Z]{3})-(\d{2,4})$/i.exec(t);
  if (m) {
    const mon = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].indexOf(m[2].toUpperCase()) + 1;
    let y = +m[3];
    if (y < 100) y += y > 50 ? 1900 : 2000;
    return mon ? utc(y, mon, +m[1]) : null;
  }
  return null;
}
function utc(y: number, mo: number, d: number): Date | null {
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? dt : null;
}

/** Lower-cases keys so CSV headers ("DOT_NUMBER") and SODA JSON ("dot_number") both work. */
export function lowerKeys(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k.trim().toLowerCase()] = v;
  return out;
}

/** Census row (any casing) → DB row. Returns null when the row has no valid USDOT number. */
export function normalizeCensusRow(input: Record<string, unknown>): CensusDbRow | null {
  const r = lowerKeys(input);
  const dot = s(r.dot_number)?.replace(/^0+/, "");
  if (!dot || !/^\d{1,8}$/.test(dot)) return null;
  const mcNumbers: string[] = [];
  for (const i of [1, 2, 3]) {
    const prefix = s(r[`docket${i}prefix`])?.toUpperCase();
    const num = s(r[`docket${i}`])?.replace(/^0+/, "");
    if (prefix && num && /^\d+$/.test(num)) mcNumbers.push(`${prefix}${num}`);
  }
  const cargo = Object.keys(CARGO_LABELS).filter((k) => flag(r[k]) === true).map((k) => CARGO_LABELS[k]);
  const other = s(r.crgo_cargoothr_desc);
  if (flag(r.crgo_cargoothr) && other) cargo.push(`Other: ${other.slice(0, 80)}`);
  return {
    usdotNumber: dot,
    legalName: s(r.legal_name),
    dbaName: s(r.dba_name),
    mcNumbers,
    statusCode: s(r.status_code)?.toUpperCase() ?? null,
    carrierOperation: s(r.carrier_operation)?.toUpperCase() ?? null,
    classification: s(r.classdef),
    phyStreet: s(r.phy_street),
    phyCity: s(r.phy_city),
    phyState: s(r.phy_state),
    phyZip: s(r.phy_zip),
    phyCountry: s(r.phy_country),
    mailCity: s(r.carrier_mailing_city),
    mailState: s(r.carrier_mailing_state),
    mailZip: s(r.carrier_mailing_zip),
    mailCountry: s(r.carrier_mailing_country),
    powerUnits: int(r.power_units),
    trucks: int(r.truck_units),
    totalDrivers: int(r.total_drivers),
    totalCdl: int(r.total_cdl),
    hazmat: flag(r.hm_ind),
    cargo,
    mcs150Date: parseCensusDate(r.mcs150_date),
    mcs150Mileage: int(r.mcs150_mileage),
    mcs150MileageYear: int(r.mcs150_mileage_year),
    addDate: parseCensusDate(r.add_date),
    safetyRating: s(r.safety_rating)?.toUpperCase() ?? null,
    safetyRatingDate: parseCensusDate(r.safety_rating_date),
  };
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const titleCase = (t: string) => t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** DB row → normalized CarrierRecord. Authority, insurance and inspections are not in the census. */
export function censusRowToCarrierRecord(row: CensusDbRow, sourceUpdatedAt: string | null): CarrierRecord {
  const rec = emptyCarrierRecord(row.usdotNumber);
  const mc = row.mcNumbers.find((m) => m.startsWith("MC")) ?? row.mcNumbers[0] ?? null;
  return {
    ...rec,
    legalName: row.legalName,
    dbaName: row.dbaName,
    mcNumber: mc,
    physicalAddress: row.phyCity || row.phyState || row.phyStreet
      ? { street: row.phyStreet, city: row.phyCity, state: row.phyState, postalCode: row.phyZip, country: row.phyCountry }
      : null,
    mailingAddress: row.mailCity || row.mailState
      ? { street: null, city: row.mailCity, state: row.mailState, postalCode: row.mailZip, country: row.mailCountry }
      : null,
    carrierOperation: row.carrierOperation ? OPERATION_LABELS[row.carrierOperation] ?? row.carrierOperation : null,
    operationClassification: row.classification ? row.classification.split(/[;,]/).map((c) => titleCase(c.trim())).filter(Boolean) : null,
    registrationStatus: row.statusCode ? STATUS_LABELS[row.statusCode] ?? row.statusCode : null,
    powerUnits: row.powerUnits,
    drivers: row.totalDrivers,
    cargoCarried: row.cargo.length ? row.cargo : null,
    hazmat: row.hazmat,
    mcs150Date: iso(row.mcs150Date),
    mcs150Mileage: row.mcs150Mileage !== null || row.mcs150MileageYear !== null ? { miles: row.mcs150Mileage, year: row.mcs150MileageYear } : null,
    safetyRating: row.safetyRating ? SAFETY_LABELS[row.safetyRating] ?? row.safetyRating : null,
    safetyRatingDate: iso(row.safetyRatingDate),
    sourceUpdatedAt,
  };
}
