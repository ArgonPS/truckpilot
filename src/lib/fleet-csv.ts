import { parse } from "csv-parse/sync";

/**
 * CSV import parsing (pure, unit-tested). Headers are matched loosely ("First name", "first_name",
 * "FIRSTNAME" all work). Values stay strings; the fleet schemas validate them. Dates may be
 * YYYY-MM-DD or MM/DD/YYYY. Columns that look like SSNs or full license numbers are rejected outright.
 */
export const MAX_IMPORT_ROWS = 500;

export const DRIVER_COLUMNS = {
  firstName: ["firstname", "first", "givenname"],
  lastName: ["lastname", "last", "surname", "familyname"],
  email: ["email", "emailaddress"],
  phone: ["phone", "phonenumber", "mobile", "cell"],
  employmentStatus: ["employmentstatus", "employment", "type"],
  employmentStartDate: ["employmentstartdate", "startdate", "hiredate", "hired"],
  licenseClass: ["licenseclass", "cdlclass", "class"],
  licenseJurisdiction: ["licensejurisdiction", "licensestate", "state"],
  licenseExpiresOn: ["licenseexpireson", "licenseexpiration", "licenseexpires", "cdlexpiration"],
  medicalCertExpiresOn: ["medicalcertexpireson", "medicalcardexpiration", "medicalexpiration", "medicalcertexpiration", "medcardexpiration"],
  notes: ["notes", "note", "comments"],
} as const;

export const VEHICLE_COLUMNS = {
  type: ["type", "vehicletype", "unittype"],
  unitNumber: ["unitnumber", "unit", "unitno", "truck", "trucknumber"],
  vin: ["vin", "vinnumber"],
  make: ["make", "manufacturer"],
  model: ["model"],
  year: ["year", "modelyear"],
  registrationJurisdiction: ["registrationjurisdiction", "registrationstate", "platestate", "state"],
  licensePlate: ["licenseplate", "plate", "platenumber"],
  registrationExpiresOn: ["registrationexpireson", "registrationexpiration", "registrationexpires"],
  inspectionExpiresOn: ["inspectionexpireson", "inspectionexpiration", "annualinspection", "inspectiondue"],
  insuranceExpiresOn: ["insuranceexpireson", "insuranceexpiration"],
  odometerMiles: ["odometermiles", "odometer", "miles", "mileage"],
  notes: ["notes", "note", "comments"],
} as const;

const FORBIDDEN = ["ssn", "socialsecurity", "socialsecuritynumber", "licensenumber", "cdlnumber", "dlnumber", "driverslicensenumber"];

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

export class CsvImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export function normalizeDate(v: string) {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : v.trim();
}

const VEHICLE_TYPES: Record<string, string> = { tractor: "TRACTOR", truck: "STRAIGHT_TRUCK", straighttruck: "STRAIGHT_TRUCK", boxtruck: "STRAIGHT_TRUCK", trailer: "TRAILER", other: "OTHER" };
const EMPLOYMENT: Record<string, string> = { employee: "EMPLOYEE", owneroperator: "OWNER_OPERATOR", contractor: "CONTRACTOR", terminated: "TERMINATED" };

export function parseFleetCsv(kind: "drivers" | "vehicles", text: string) {
  const columns = kind === "drivers" ? DRIVER_COLUMNS : VEHICLE_COLUMNS;
  let records: string[][];
  try {
    records = parse(text.replace(/^﻿/, ""), { skip_empty_lines: true, relax_column_count: true, trim: true, to: MAX_IMPORT_ROWS + 1 });
  } catch {
    throw new CsvImportError("The file couldn't be read as CSV. Save it as CSV (comma separated) and try again.");
  }
  if (records.length < 2) throw new CsvImportError("The file needs a header row and at least one data row.");
  const header = records[0].map(norm);
  if (header.some((h) => FORBIDDEN.includes(h))) throw new CsvImportError("Remove Social Security and license number columns. TruckPilot Pro doesn't store them.");
  const map = new Map<number, string>();
  header.forEach((h, i) => {
    for (const [field, aliases] of Object.entries(columns)) {
      if (h === norm(field) || (aliases as readonly string[]).includes(h)) {
        if (![...map.values()].includes(field)) map.set(i, field);
        return;
      }
    }
  });
  const required = kind === "drivers" ? ["firstName", "lastName"] : ["type"];
  const missing = required.filter((r) => ![...map.values()].includes(r));
  if (missing.length) throw new CsvImportError(`Missing required column(s): ${missing.join(", ")}.`);
  const rows = records.slice(1, MAX_IMPORT_ROWS + 1).map((r) => {
    const o: Record<string, string> = {};
    map.forEach((field, i) => {
      let v = r[i] ?? "";
      if (/On$|Date$/.test(field)) v = normalizeDate(v);
      if (field === "type") v = VEHICLE_TYPES[norm(v)] ?? v.toUpperCase();
      if (field === "employmentStatus") v = EMPLOYMENT[norm(v)] ?? (v ? v.toUpperCase() : "EMPLOYEE");
      if (field === "licenseClass") v = /^non/i.test(v) ? "NON_CDL" : v.toUpperCase();
      o[field] = v;
    });
    return o;
  });
  return { rows, truncated: records.length - 1 > MAX_IMPORT_ROWS, ignoredColumns: records[0].filter((_, i) => !map.has(i)) };
}

export function templateCsv(kind: "drivers" | "vehicles") {
  return kind === "drivers"
    ? "First name,Last name,Email,Phone,Employment status,Start date,License class,License state,License expiration,Medical card expiration,Notes\r\nJane,Example,jane@example.com,555-0100,Employee,2024-01-15,A,TX,2027-06-30,2026-12-31,\r\n"
    : "Type,Unit number,VIN,Make,Model,Year,Plate state,License plate,Registration expiration,Inspection expiration,Odometer,Notes\r\nTractor,101,1FUJGLDR0CLBP8834,Freightliner,Cascadia,2020,TX,ABC1234,2027-03-31,2027-01-15,412000,\r\n";
}
