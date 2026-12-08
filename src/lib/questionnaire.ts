import { z } from "zod";

/**
 * Free assessment questionnaire: shared by the client wizard and server validation.
 * Questions are informational; answers never produce a "violation".
 */
const triState = z.enum(["yes", "no", "unsure"]);
const recordState = z.enum(["yes", "partial", "no", "unsure"]);
const count = z.coerce.number().int().min(0, "Enter 0 or more").max(10_000, "Enter a smaller number");

export const CARGO_OPTIONS = [
  ["general", "General freight"],
  ["refrigerated", "Refrigerated / food"],
  ["building", "Building materials"],
  ["auto", "Vehicles / car hauling"],
  ["bulk", "Dry or liquid bulk"],
  ["household", "Household goods (moving)"],
  ["livestock", "Livestock / agricultural"],
  ["hazmat", "Hazardous materials"],
  ["other", "Other"],
] as const;
export const CARGO_KEYS = CARGO_OPTIONS.map(([k]) => k) as [string, ...string[]];

export const answersSchema = z.object({
  companyName: z.string().trim().min(2, "Enter your company name").max(120),
  usdotNumber: z.string().trim().regex(/^\d{1,8}$/, "USDOT numbers are 1–8 digits").nullable(),
  hasUsdot: z.enum(["yes", "no", "applying"]),
  powerUnits: count,
  drivers: count,
  cdlDrivers: triState,
  operationScope: z.enum(["interstate", "intrastate", "both", "unsure"]),
  operationType: z.enum(["for_hire", "private", "unsure"]),
  cargo: z.array(z.enum(CARGO_KEYS)).max(CARGO_KEYS.length),
  hazmat: triState,
  newEntrant: triState,
  safetyAuditNotice: triState.optional(),
  dqFiles: z.enum(["complete", "partial", "none", "unsure"]).optional(),
  drugTesting: z.enum(["enrolled", "not_enrolled", "unsure"]).optional(),
  inspectionRecords: recordState,
  maintenanceRecords: recordState,
  servicesNeeded: z.array(z.string().max(80)).max(20).default([]),
});
export type Answers = z.infer<typeof answersSchema>;
export type PartialAnswers = Partial<Answers>;

export type StepKey = "company" | "fleet" | "operations" | "history" | "records" | "services";
export interface StepDef { key: StepKey; title: string; intro: string; fields: (keyof Answers)[] }

export const STEPS: StepDef[] = [
  { key: "company", title: "Your company", intro: "Look up your USDOT number to pre-fill public information, or continue without one.", fields: ["companyName", "usdotNumber", "hasUsdot"] },
  { key: "fleet", title: "Fleet and drivers", intro: "Rough numbers are fine. You can change them later.", fields: ["powerUnits", "drivers", "cdlDrivers"] },
  { key: "operations", title: "How you operate", intro: "This helps us show which topics may be relevant.", fields: ["operationScope", "operationType", "cargo", "hazmat"] },
  { key: "history", title: "Company history", intro: "Newer carriers often have a few extra steps.", fields: ["newEntrant", "safetyAuditNotice"] },
  { key: "records", title: "Your current records", intro: "Be honest. This is private and only used to suggest where to start.", fields: ["dqFiles", "drugTesting", "inspectionRecords", "maintenanceRecords"] },
  { key: "services", title: "Anything you need help with?", intro: "Optional. Pick any services you're interested in.", fields: ["servicesNeeded"] },
];

/** Whether a question is shown, given the answers so far (conditional questionnaire). */
export function isFieldVisible(field: keyof Answers, a: PartialAnswers): boolean {
  switch (field) {
    case "usdotNumber": return a.hasUsdot !== "no";
    case "safetyAuditNotice": return a.newEntrant === "yes" || a.newEntrant === "unsure";
    case "dqFiles": return (a.drivers ?? 0) > 0;
    case "drugTesting": return a.cdlDrivers === "yes" || a.cdlDrivers === "unsure";
    default: return true;
  }
}

export function visibleSteps(opts: { showServicesStep: boolean }): StepDef[] {
  return STEPS.filter((s) => s.key !== "services" || opts.showServicesStep);
}

/** Validates only the visible fields of one step. Returns field → message. */
export function validateStep(step: StepKey, a: PartialAnswers): Record<string, string> {
  const def = STEPS.find((s) => s.key === step);
  if (!def) return {};
  const errors: Record<string, string> = {};
  const shape = answersSchema.shape;
  for (const f of def.fields) {
    if (!isFieldVisible(f, a)) continue;
    const schema = shape[f] as z.ZodTypeAny;
    const value = a[f];
    if (f === "usdotNumber" && a.hasUsdot === "applying" && (value === null || value === undefined || value === "")) continue;
    const r = schema.safeParse(value === "" ? undefined : value);
    if (!r.success) errors[f] = value === undefined || value === "" ? "Please answer this question" : r.error.issues[0]?.message ?? "Invalid answer";
  }
  return errors;
}

/** Clears answers to questions that are no longer visible so stale answers don't drive results. */
export function pruneHidden(a: PartialAnswers): PartialAnswers {
  const out: PartialAnswers = { ...a };
  for (const f of Object.keys(out) as (keyof Answers)[]) if (!isFieldVisible(f, out)) delete out[f];
  if (out.hasUsdot === "no") out.usdotNumber = null;
  if (out.cargo?.includes("hazmat") && out.hazmat !== "yes") out.hazmat = "yes";
  return out;
}

/** Flat facts used by admin-editable topic conditions. */
export function answersToFacts(a: Answers, publicRecord: { found: boolean; registrationStatus: string | null } = { found: false, registrationStatus: null }) {
  return {
    ...a,
    interstate: a.operationScope === "interstate" || a.operationScope === "both",
    scopeUnsure: a.operationScope === "unsure",
    forHire: a.operationType === "for_hire",
    hasDrivers: a.drivers > 0,
    hasCdlDrivers: a.cdlDrivers === "yes",
    hasVehicles: a.powerUnits > 0,
    publicRecordFound: publicRecord.found,
    registrationStatus: publicRecord.registrationStatus,
  } as Record<string, unknown>;
}

export const HELP: Partial<Record<keyof Answers, string>> = {
  usdotNumber: "A USDOT number identifies your company in FMCSA's systems. It's on your truck's door and your registration paperwork.",
  powerUnits: "Power units are trucks or tractors that pull or carry freight. Don't count trailers.",
  cdlDrivers: "A commercial driver's license (CDL) is generally needed for heavier vehicles, passenger vehicles and placarded hazmat loads.",
  operationScope: "Interstate means your trips, or the freight you carry, cross state lines (including freight that started or will end in another state). Intrastate means you only operate within one state.",
  operationType: "For-hire means you haul other people's freight for pay. Private means you only move your own company's goods.",
  hazmat: "Hazardous materials are substances like fuel, chemicals or compressed gases that require placards or special handling.",
  newEntrant: "Carriers that recently received a USDOT number go through a new entrant monitoring period, which usually includes a safety audit.",
  safetyAuditNotice: "A letter or email from FMCSA or a state partner scheduling a safety audit or review.",
  dqFiles: "A driver qualification (DQ) file holds records for each driver, such as their application, driving record checks and medical certificate.",
  drugTesting: "Carriers with CDL drivers usually take part in a drug and alcohol testing program, often through a consortium.",
  inspectionRecords: "Records such as annual vehicle inspection reports and roadside inspection reports.",
  maintenanceRecords: "Repair and maintenance history for each truck and trailer.",
};
