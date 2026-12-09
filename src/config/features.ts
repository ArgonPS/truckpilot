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
  { key: "feature.document_intake", label: "Email document intake", description: "Forward documents to your company address. You file each one yourself." },
  { key: "feature.public_safety", label: "Public inspection and crash records", description: "Roadside inspections and reported crashes from FMCSA public files, when that data is available." },
  { key: "feature.monthly_report", label: "Monthly compliance summary", description: "An emailed summary of your own records. Not a government certificate." },
  { key: "feature.clearinghouse", label: "Clearinghouse record tracking", description: "Store query records and reminders. You still run the queries on the official site." },
  { key: "feature.driver_applications", label: "Driver applications", description: "Send an application link and track onboarding. The form is not a reviewed legal employment application." },
  { key: "feature.accident_register", label: "Accident register", description: "A company record of accidents you enter. It does not assign fault." },
  { key: "support.email", label: "Email support", description: "Ticketed support from the help center." },
  { key: "support.priority", label: "Priority support", description: "Your tickets are answered first." },
];

export const FEATURE_BY_KEY = new Map(FEATURE_CATALOG.map((f) => [f.key, f]));

/** The advertised feature list for a plan: only catalogue features, in catalogue order. */
export function advertisedFeatures(entitlementKeys: Iterable<string>): FeatureDefinition[] {
  const keys = new Set(entitlementKeys);
  return FEATURE_CATALOG.filter((f) => keys.has(f.key));
}
