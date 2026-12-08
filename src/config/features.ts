/**
 * Catalogue of plan entitlement keys that correspond to features that exist in the product.
 * Pricing pages, landing pages and the plan editor read this list, so a plan can only advertise
 * what is built. Prices, limits and which plan gets which key stay in the database (Admin → Plans).
 * To advertise a new feature: build it, add its key here, then enable it on plans in the admin.
 */
export interface FeatureDefinition {
  key: string;
  label: string;
  description: string;
}

export const FEATURE_CATALOG: FeatureDefinition[] = [
  { key: "feature.dashboard", label: "Compliance dashboard and reports", description: "Overview, readiness summary, printable reports and CSV exports." },
  { key: "feature.checklist", label: "Personalized task list and calendar", description: "Tasks built from your operation, drivers, vehicles and documents, with recurring deadlines." },
  { key: "feature.reminders", label: "Automated email reminders", description: "Due and overdue reminders on a schedule you control." },
  { key: "feature.fleet", label: "Driver, truck and trailer records", description: "Licenses, medical cards, maintenance and inspection history." },
  { key: "feature.documents", label: "Secure document vault", description: "Encrypted storage, malware scanning, versions, previews and expiration tracking." },
  { key: "feature.public_record", label: "Public record check", description: "Compare your company profile with FMCSA public data on demand and choose which changes to apply." },
  { key: "feature.dq_files", label: "Driver qualification file checklist", description: "Per-driver checklist with an upload for each item." },
  { key: "feature.academy", label: "Training academy", description: "Self-paced courses with quizzes, progress tracking and completion records." },
  { key: "feature.templates", label: "Downloadable document templates", description: "Printable forms and logs you can adapt for your company." },
  { key: "feature.audit_center", label: "Audit preparation workspace", description: "Checklist built from your records and a downloadable document package." },
  { key: "feature.ai_documents", label: "AI document suggestions", description: "Suggests the document type and expiration date for you to confirm." },
  { key: "feature.ai_support", label: "AI help assistant", description: "Answers questions from our reviewed help articles, with links to sources." },
  { key: "support.email", label: "Email support", description: "Ticketed support from the help center." },
  { key: "support.priority", label: "Priority support", description: "Your tickets are answered first." },
];

export const FEATURE_BY_KEY = new Map(FEATURE_CATALOG.map((f) => [f.key, f]));

/** The advertised feature list for a plan: only catalogue features, in catalogue order. */
export function advertisedFeatures(entitlementKeys: Iterable<string>): FeatureDefinition[] {
  const keys = new Set(entitlementKeys);
  return FEATURE_CATALOG.filter((f) => keys.has(f.key));
}
