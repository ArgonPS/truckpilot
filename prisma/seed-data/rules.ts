/**
 * Candidate compliance rules. ALL are seeded inactive with review status
 * PENDING_PROFESSIONAL_REVIEW. Summaries and citations must be validated by a qualified
 * professional before any rule is activated. See docs/REGULATORY_RULES.md.
 */
type Subject = "ORGANIZATION" | "DRIVER" | "VEHICLE";
export interface CandidateRule {
  key: string; category: string; title: string; description: string; subjectType: Subject;
  applicability: unknown; deadlineLogic: unknown; recurrence?: unknown; requiredEvidence: string[];
  citation: string; sourceUrl?: string;
}

export const CATEGORIES = [
  { key: "fmcsa_registration", name: "FMCSA registration" },
  { key: "mcs150", name: "MCS-150 biennial updates" },
  { key: "operating_authority", name: "Operating authority" },
  { key: "ucr", name: "UCR registration" },
  { key: "boc3", name: "BOC-3 process agent" },
  { key: "dq_files", name: "Driver qualification files" },
  { key: "medical_certificates", name: "Driver medical certificates" },
  { key: "cdl", name: "Commercial driver's licenses" },
  { key: "mvr", name: "Motor vehicle record reviews" },
  { key: "drug_alcohol", name: "Drug and alcohol testing" },
  { key: "clearinghouse", name: "FMCSA Clearinghouse" },
  { key: "hos", name: "Hours-of-service recordkeeping" },
  { key: "eld", name: "Electronic logging devices" },
  { key: "maintenance", name: "Vehicle maintenance" },
  { key: "periodic_inspection", name: "Periodic vehicle inspections" },
  { key: "insurance", name: "Insurance documentation" },
  { key: "ifta", name: "IFTA reporting" },
  { key: "irp", name: "IRP registration" },
  { key: "accidents", name: "Accident records" },
  { key: "new_entrant", name: "New entrant safety audits" },
  { key: "hazmat", name: "Hazardous materials" },
];

const interstate = { fact: "operation.interstate", op: "eq", value: true };
const cdl = { fact: "fleet.requiresCdl", op: "eq", value: true };
const ecfr = (part: string) => `https://www.ecfr.gov/current/title-49/part-${part}`;

export const CANDIDATE_RULES: CandidateRule[] = [
  { key: "RULE-USDOT-REGISTRATION", category: "fmcsa_registration", title: "Maintain an active USDOT registration", description: "Confirm your operation has an active USDOT number where required.", subjectType: "ORGANIZATION", applicability: { any: [interstate, { fact: "profile.hasUsdot", op: "eq", value: true }] }, deadlineLogic: { type: "none" }, requiredEvidence: ["OPERATING_AUTHORITY"], citation: "49 CFR 390.19, 390.201", sourceUrl: ecfr("390") },
  { key: "RULE-MCS150-BIENNIAL", category: "mcs150", title: "File your biennial MCS-150 update", description: "Update your registration information on the schedule assigned by your USDOT number.", subjectType: "ORGANIZATION", applicability: { fact: "profile.hasUsdot", op: "eq", value: true }, deadlineLogic: { type: "usdot_digit_schedule" }, recurrence: { every: { months: 24 } }, requiredEvidence: ["OPERATING_AUTHORITY"], citation: "49 CFR 390.19(b)", sourceUrl: ecfr("390") },
  { key: "RULE-OPERATING-AUTHORITY", category: "operating_authority", title: "Hold operating authority if required", description: "For-hire interstate carriers of regulated commodities generally need operating authority.", subjectType: "ORGANIZATION", applicability: { all: [interstate, { fact: "operation.forHire", op: "eq", value: true }] }, deadlineLogic: { type: "none" }, requiredEvidence: ["OPERATING_AUTHORITY"], citation: "49 CFR Part 365", sourceUrl: ecfr("365") },
  { key: "RULE-BOC3", category: "boc3", title: "Keep a BOC-3 process agent designation on file", description: "Authority holders designate process agents.", subjectType: "ORGANIZATION", applicability: { fact: "profile.hasAuthority", op: "eq", value: true }, deadlineLogic: { type: "none" }, requiredEvidence: ["OPERATING_AUTHORITY"], citation: "49 CFR Part 366", sourceUrl: ecfr("366") },
  { key: "RULE-UCR-ANNUAL", category: "ucr", title: "Complete annual UCR registration", description: "Interstate carriers generally register annually under the UCR program. Dates and fees must be confirmed each year.", subjectType: "ORGANIZATION", applicability: interstate, deadlineLogic: { type: "annual_fixed", month: 12, day: 31, needsAnnualConfirmation: true }, recurrence: { every: { years: 1 } }, requiredEvidence: ["TAX_REGISTRATION"], citation: "49 U.S.C. 14504a; UCR Agreement" },
  { key: "RULE-INSURANCE-FILING", category: "insurance", title: "Maintain required insurance on file", description: "Keep proof of minimum financial responsibility current.", subjectType: "ORGANIZATION", applicability: interstate, deadlineLogic: { type: "anchor_field", field: "org.insuranceExpiresOn" }, requiredEvidence: ["INSURANCE"], citation: "49 CFR Part 387", sourceUrl: ecfr("387") },
  { key: "RULE-DQ-FILE", category: "dq_files", title: "Maintain a driver qualification file", description: "Keep a qualification file for each driver.", subjectType: "DRIVER", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "none" }, requiredEvidence: ["DRIVER_QUALIFICATION"], citation: "49 CFR 391.51", sourceUrl: ecfr("391") },
  { key: "RULE-MED-CERT", category: "medical_certificates", title: "Keep driver medical certificate current", description: "Track each driver's medical examiner's certificate expiration.", subjectType: "DRIVER", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "anchor_field", field: "driver.medicalCertExpiresOn" }, requiredEvidence: ["MEDICAL_CERTIFICATE"], citation: "49 CFR 391.41–391.45", sourceUrl: ecfr("391") },
  { key: "RULE-CDL-EXPIRY", category: "cdl", title: "Keep driver CDL current", description: "Track CDL expiration for drivers who need a CDL.", subjectType: "DRIVER", applicability: cdl, deadlineLogic: { type: "anchor_field", field: "driver.licenseExpiresOn" }, requiredEvidence: ["CDL"], citation: "49 CFR Part 383", sourceUrl: ecfr("383") },
  { key: "RULE-MVR-ANNUAL", category: "mvr", title: "Complete annual driving record review", description: "Obtain and review each driver's motor vehicle record at least annually.", subjectType: "DRIVER", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "anchor_offset", field: "driver.lastMvrReviewOn", offset: { months: 12 } }, recurrence: { every: { years: 1 } }, requiredEvidence: ["DRIVER_QUALIFICATION"], citation: "49 CFR 391.25", sourceUrl: ecfr("391") },
  { key: "RULE-DA-PROGRAM", category: "drug_alcohol", title: "Participate in a drug and alcohol testing program", description: "Carriers with CDL drivers maintain a testing program.", subjectType: "ORGANIZATION", applicability: cdl, deadlineLogic: { type: "none" }, requiredEvidence: ["GENERAL"], citation: "49 CFR Part 382; Part 40", sourceUrl: ecfr("382") },
  { key: "RULE-CLEARINGHOUSE-QUERY", category: "clearinghouse", title: "Run annual Clearinghouse queries", description: "Query the Clearinghouse for each CDL driver at least annually.", subjectType: "DRIVER", applicability: cdl, deadlineLogic: { type: "anchor_offset", field: "driver.lastClearinghouseQueryOn", offset: { months: 12 } }, recurrence: { every: { years: 1 } }, requiredEvidence: ["DRIVER_QUALIFICATION"], citation: "49 CFR 382.701", sourceUrl: ecfr("382") },
  { key: "RULE-HOS-RECORDS", category: "hos", title: "Retain hours-of-service records", description: "Keep records of duty status and supporting documents for the required period.", subjectType: "ORGANIZATION", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "none" }, requiredEvidence: ["GENERAL"], citation: "49 CFR Part 395", sourceUrl: ecfr("395") },
  { key: "RULE-ELD", category: "eld", title: "Use a registered ELD unless exempt", description: "Confirm ELD use or document the exception that applies.", subjectType: "ORGANIZATION", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "none" }, requiredEvidence: ["GENERAL"], citation: "49 CFR 395.8; Part 395 Subpart B", sourceUrl: ecfr("395") },
  { key: "RULE-ANNUAL-INSPECTION", category: "periodic_inspection", title: "Complete annual periodic inspection", description: "Each commercial motor vehicle needs a periodic inspection at least annually.", subjectType: "VEHICLE", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "anchor_field", field: "vehicle.inspectionExpiresOn" }, recurrence: { every: { years: 1 } }, requiredEvidence: ["INSPECTION_REPORT"], citation: "49 CFR 396.17", sourceUrl: ecfr("396") },
  { key: "RULE-MAINT-RECORDS", category: "maintenance", title: "Keep maintenance records per vehicle", description: "Maintain systematic inspection, repair and maintenance records.", subjectType: "VEHICLE", applicability: { fact: "fleet.gvwrOver10k", op: "eq", value: true }, deadlineLogic: { type: "none" }, requiredEvidence: ["MAINTENANCE_RECORD"], citation: "49 CFR 396.3", sourceUrl: ecfr("396") },
  { key: "RULE-IFTA-QUARTERLY", category: "ifta", title: "File quarterly IFTA return", description: "Carriers with IFTA-qualified vehicles file quarterly fuel tax returns.", subjectType: "ORGANIZATION", applicability: { fact: "ifta.qualifiedVehicle", op: "eq", value: true }, deadlineLogic: { type: "quarterly_following_month_end" }, recurrence: { every: { months: 3 } }, requiredEvidence: ["TAX_REGISTRATION"], citation: "IFTA Articles of Agreement" },
  { key: "RULE-IRP", category: "irp", title: "Renew IRP apportioned registration", description: "Renew apportioned registration for qualifying vehicles.", subjectType: "VEHICLE", applicability: { fact: "irp.apportioned", op: "eq", value: true }, deadlineLogic: { type: "anchor_field", field: "vehicle.registrationExpiresOn" }, recurrence: { every: { years: 1 } }, requiredEvidence: ["VEHICLE_REGISTRATION"], citation: "International Registration Plan" },
  { key: "RULE-ACCIDENT-REGISTER", category: "accidents", title: "Maintain an accident register", description: "Keep a register of recordable accidents.", subjectType: "ORGANIZATION", applicability: interstate, deadlineLogic: { type: "none" }, requiredEvidence: ["GENERAL"], citation: "49 CFR 390.15", sourceUrl: ecfr("390") },
  { key: "RULE-NEW-ENTRANT-AUDIT", category: "new_entrant", title: "Prepare for the new entrant safety audit", description: "New carriers are monitored and audited during the new entrant period.", subjectType: "ORGANIZATION", applicability: { fact: "profile.isNewEntrant", op: "eq", value: true }, deadlineLogic: { type: "relative_to_start", field: "profile.authorityGrantedOn", offset: { months: 12 } }, requiredEvidence: ["SAFETY_AUDIT"], citation: "49 CFR Part 385 Subpart D", sourceUrl: ecfr("385") },
];
