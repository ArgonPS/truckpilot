/**
 * Organization-level facts the rules engine can use. Customers confirm these in Settings → Compliance
 * profile; until then a fact is unknown (never assumed). Labels are plain-language questions.
 */
export type FactKind = "boolean" | "date";
export interface FactDef { key: string; kind: FactKind; label: string; help: string }

export const ORG_FACTS: FactDef[] = [
  { key: "operation.interstate", kind: "boolean", label: "Do you operate across state lines (interstate)?", help: "Including trips that start or end in another state, or freight that crossed state lines." },
  { key: "operation.forHire", kind: "boolean", label: "Do you haul other people's freight for pay (for-hire)?", help: "Answer no if you only move your own company's goods." },
  { key: "operation.hazmat", kind: "boolean", label: "Do you haul hazardous materials?", help: "Any placarded or regulated hazardous materials." },
  { key: "fleet.gvwrOver10k", kind: "boolean", label: "Do any of your vehicles weigh more than 10,000 lbs (GVWR or GCWR)?", help: "Check the weight rating on the door label or registration." },
  { key: "fleet.requiresCdl", kind: "boolean", label: "Do any of your drivers need a CDL for the vehicles they drive?", help: "Usually vehicles over 26,000 lbs, buses, or placarded hazmat." },
  { key: "profile.hasAuthority", kind: "boolean", label: "Do you hold operating authority (an MC number)?", help: "For-hire interstate carriers of regulated freight usually do." },
  { key: "profile.isNewEntrant", kind: "boolean", label: "Did you get your USDOT number in the last 18 months?", help: "Newer carriers often have extra steps such as a safety audit." },
  { key: "profile.authorityGrantedOn", kind: "date", label: "When was your USDOT number or authority granted?", help: "Used to estimate new-carrier timelines." },
  { key: "ifta.qualifiedVehicle", kind: "boolean", label: "Do you run IFTA-qualified vehicles?", help: "Generally vehicles over 26,000 lbs or with 3+ axles traveling in more than one jurisdiction." },
  { key: "irp.apportioned", kind: "boolean", label: "Do you have apportioned (IRP) plates?", help: "Plates that let you travel in multiple jurisdictions." },
  { key: "org.insuranceExpiresOn", kind: "date", label: "When does your company's liability insurance policy renew?", help: "We'll remind you ahead of this date." },
];
export const ORG_FACT_KEYS = new Set(ORG_FACTS.map((f) => f.key));

/** Normalizes form input into stored facts: true/false, ISO dates, or removed (unknown). */
export function normalizeFactInput(input: Record<string, string | null | undefined>): Record<string, boolean | string> {
  const out: Record<string, boolean | string> = {};
  for (const def of ORG_FACTS) {
    const raw = input[def.key];
    if (raw === undefined || raw === null || raw === "" || raw === "unknown") continue;
    if (def.kind === "boolean") {
      if (raw === "yes" || raw === "true") out[def.key] = true;
      else if (raw === "no" || raw === "false") out[def.key] = false;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) out[def.key] = raw;
  }
  return out;
}
