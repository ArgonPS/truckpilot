/**
 * Paid-search (Google Ads) landing pages, served at /lp/<slug>. Each page matches one ad group's
 * keywords. Rules for this copy:
 *  - describe only features that exist in the product today;
 *  - TruckPilot Pro is self-service software: never advertise professional or managed services;
 *  - no urgency tactics, guarantees, fabricated stats, reviews or badges;
 *  - never imply TruckPilot Pro is, or is endorsed by, a government agency.
 */
import type { IconKey } from "./landing-pages";

export interface AdLandingPage {
  slug: string;
  adGroup: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  headline: string;
  subhead: string;
  bullets: string[];
  features: { icon: IconKey; title: string; body: string }[];
  howTitle: string;
  steps: { title: string; body: string }[];
  /** Plan keys to emphasize in the pricing block, in order. */
  plans: string[];
  faqs: { q: string; a: string }[];
  note?: string;
  official?: { label: string; href: string };
}

const COMMON_FEATURES = {
  reminders: { icon: "bell", title: "Expiration reminders", body: "Email reminders before licenses, medical cards, registrations, inspections and insurance expire, plus a daily summary when something is due." },
  vault: { icon: "folder", title: "Secure document vault", body: "Upload PDFs and phone photos. Files are stored privately, scanned for malware, versioned and searchable." },
  drivers: { icon: "users", title: "Driver records", body: "License and medical card dates, record reviews and each driver's documents in one place." },
  vehicles: { icon: "truck", title: "Trucks and trailers", body: "Registration, periodic inspection and insurance dates, maintenance logs and inspection history." },
  tasks: { icon: "clipboard", title: "Task list and calendar", body: "See what's due, assign it, attach evidence and mark it done. Repeating tasks schedule themselves." },
  reports: { icon: "chart", title: "Reports and exports", body: "A printable summary of what's done and what's coming up, and CSV exports of all your records." },
  dq: { icon: "file", title: "Driver qualification file checklist", body: "Track the records many carriers keep for each driver and see at a glance what's on file. Professional plan and above." },
  audit: { icon: "clipboard", title: "Audit preparation workspace", body: "A checklist generated from your drivers, vehicles and documents, and a one-click ZIP of your current records with an index. Professional plan and above." },
  academy: { icon: "graduation", title: "Training academy", body: "Short self-paced courses with quizzes. Assign them to drivers and see who has finished." },
  templates: { icon: "file", title: "Printable templates", body: "Forms and logs, such as a driver application and a vehicle maintenance log, to adapt for your company." },
} as const;

export const AD_LANDING_PAGES: Record<string, AdLandingPage> = {
  "dot-compliance-software": {
    slug: "dot-compliance-software",
    adGroup: "DOT compliance software",
    metaTitle: "DOT compliance software for small carriers",
    metaDescription: "Track driver, vehicle and company deadlines, store documents securely and get reminders before things expire. Start with a free assessment.",
    eyebrow: "DOT compliance software",
    headline: "Keep your DOT paperwork organized and your renewals on time.",
    subhead: "TruckPilot Pro is simple software for owner-operators and small fleets: one place for your drivers, trucks, documents and deadlines, with reminders before anything expires.",
    bullets: ["Reminders before licenses, medical cards, registrations and inspections expire", "Private, malware-scanned document storage", "Plans from a single truck upward, cancel anytime"],
    features: [COMMON_FEATURES.reminders, COMMON_FEATURES.vault, COMMON_FEATURES.drivers, COMMON_FEATURES.vehicles, COMMON_FEATURES.tasks, COMMON_FEATURES.reports],
    howTitle: "How it works",
    steps: [
      { title: "Take the free assessment", body: "Answer a few questions about your operation. Takes about five minutes, no credit card." },
      { title: "Add your drivers and trucks", body: "Enter the dates you already know and upload documents from your phone." },
      { title: "Get reminders and stay organized", body: "Your task list and calendar fill in automatically from your records." },
    ],
    plans: ["starter", "professional"],
    faqs: [
      { q: "Is TruckPilot Pro a government website?", a: "No. TruckPilot Pro is an independent software company. We're not affiliated with FMCSA, USDOT or any government agency, and official filings are made directly with those agencies." },
      { q: "Does TruckPilot Pro tell me I'm compliant?", a: "No. TruckPilot Pro shows how complete your own checklist and records are. That's organizational readiness, not a verified determination of regulatory compliance." },
      { q: "Can I cancel?", a: "Yes, anytime from Billing. Cancellation takes effect at the end of the paid period, and you can still view and export your records for the retention period described in our privacy policy." },
    ],
  },
  "trucking-compliance-services": {
    slug: "trucking-compliance-services",
    adGroup: "Trucking compliance services",
    metaTitle: "Trucking compliance management, made simple",
    metaDescription: "Do-it-yourself compliance management software for owner-operators and small fleets: reminders, document storage, driver and vehicle records.",
    eyebrow: "Trucking compliance management",
    headline: "Manage your trucking compliance yourself, without the spreadsheets.",
    subhead: "TruckPilot Pro gives you the tools to stay on top of your own compliance work: reminders, a secure document vault and clear task lists for your drivers and trucks.",
    bullets: ["Software you use yourself, on your phone or computer", "Reminders and a calendar built from your own records", "Transparent monthly pricing"],
    features: [COMMON_FEATURES.tasks, COMMON_FEATURES.reminders, COMMON_FEATURES.vault, COMMON_FEATURES.dq, COMMON_FEATURES.vehicles, COMMON_FEATURES.reports],
    howTitle: "What you get today",
    steps: [
      { title: "A free preliminary assessment", body: "A personalized list of topics to look into, based on your answers. Informational, not legal advice." },
      { title: "A compliance workspace", body: "Drivers, vehicles, documents, tasks and reminders in one account." },
      { title: "Help using the software", body: "A searchable help center, an AI assistant that answers from it, and email support for account questions." },
    ],
    plans: ["starter", "professional"],
    note: "TruckPilot Pro is self-service software. We don't offer done-for-you filing, consulting or managed compliance services, and no specialist will be assigned to your account.",
    faqs: [
      { q: "Will you file paperwork for me?", a: "No. TruckPilot Pro helps you organize and track your own compliance work. Many filings can be made directly with the agency at little or no cost." },
      { q: "Do I need to be an expert to use it?", a: "No. Each task explains what it's about in plain language and links to the official source where one applies." },
      { q: "Is TruckPilot Pro affiliated with the government?", a: "No. TruckPilot Pro is an independent company, not a government agency." },
    ],
  },
  "owner-operator-compliance": {
    slug: "owner-operator-compliance",
    adGroup: "Owner-operator compliance",
    metaTitle: "Owner-operator compliance tracking",
    metaDescription: "One dashboard for your authority paperwork, truck, documents and renewal dates. Built for one-truck operations. Free assessment.",
    eyebrow: "For owner-operators",
    headline: "You run the truck. Let TruckPilot Pro track the paperwork.",
    subhead: "Medical card, CDL, registration, inspection, insurance: TruckPilot Pro keeps every date and document together and reminds you before anything lapses.",
    bullets: ["Built for one truck, priced for one truck", "Snap a photo of a document and it's stored securely", "Reminders by email, with a once-a-day summary"],
    features: [COMMON_FEATURES.reminders, COMMON_FEATURES.vault, COMMON_FEATURES.vehicles, COMMON_FEATURES.tasks],
    howTitle: "Set up in an afternoon",
    steps: [
      { title: "Free assessment", body: "Tell us about your operation; get a preliminary list of topics to review." },
      { title: "Add yourself and your truck", body: "Add your license and medical card dates, truck registration and inspection dates." },
      { title: "Upload your documents", body: "Drag files in or take photos. Expiration dates you add become reminders." },
    ],
    plans: ["starter", "professional"],
    faqs: [
      { q: "I only have one truck. Is this overkill?", a: "The Starter plan is designed for a single truck and driver. You can add more later if you grow." },
      { q: "Can I use it on my phone?", a: "Yes. The app works in your phone's browser, including uploading photos of documents." },
      { q: "What happens to my files if I cancel?", a: "You keep read-only access to view and export your records for the retention period in our privacy policy." },
    ],
  },
  "new-entrant-safety-audit": {
    slug: "new-entrant-safety-audit",
    adGroup: "New entrant safety audit preparation",
    metaTitle: "New entrant safety audit preparation: get organized",
    metaDescription: "New carrier? Organize the driver, vehicle and company records you'll want on hand, track deadlines and keep documents in one place.",
    eyebrow: "For new carriers",
    headline: "New authority? Get your records organized before your safety audit.",
    subhead: "FMCSA's New Entrant Safety Assurance Program generally includes a safety audit during a new carrier's first 12 months. TruckPilot Pro helps you keep the records you'll want ready organized and up to date.",
    bullets: ["Keep driver, vehicle and company documents in one place", "Track renewal and review dates with reminders", "Print a summary of what's on file"],
    features: [COMMON_FEATURES.audit, COMMON_FEATURES.dq, COMMON_FEATURES.vault, COMMON_FEATURES.vehicles, COMMON_FEATURES.academy, COMMON_FEATURES.reports],
    howTitle: "How TruckPilot Pro helps",
    steps: [
      { title: "Free assessment", body: "Answer questions about your operation to see preliminary topics new carriers often review." },
      { title: "Organize your files", body: "Upload driver files, vehicle records and company documents, each with its own checklist." },
      { title: "Review your report", body: "See what's on file, what's missing and what's coming due." },
    ],
    plans: ["professional", "starter"],
    note: "TruckPilot Pro organizes records; it doesn't conduct, predict or guarantee the outcome of any audit, and we don't offer audit consulting. For FMCSA's own guidance, see the official New Entrant program page.",
    official: { label: "FMCSA: New Entrant Safety Assurance Program", href: "https://www.fmcsa.dot.gov/safety/new-entrant-safety-assurance-program" },
    faqs: [
      { q: "Will TruckPilot Pro make sure I pass?", a: "No one can promise that. TruckPilot Pro helps you keep records organized and dates on track; what an auditor reviews and decides is up to FMCSA." },
      { q: "When is my audit?", a: "FMCSA schedules it and will contact you. TruckPilot Pro doesn't know or predict your audit date." },
      { q: "Is TruckPilot Pro part of FMCSA?", a: "No. TruckPilot Pro is an independent company, not a government agency." },
    ],
  },
  "driver-qualification-files": {
    slug: "driver-qualification-files",
    adGroup: "Driver qualification file management",
    metaTitle: "Driver qualification file software",
    metaDescription: "Track each driver's qualification file items, license and medical card expirations, and store documents securely. Free assessment.",
    eyebrow: "Driver qualification files",
    headline: "Every driver's file, complete and in one place.",
    subhead: "See which items are on file for each driver, upload documents straight into the right slot and get reminders before licenses and medical cards expire.",
    bullets: ["A per-driver checklist of commonly kept file items", "Expiration tracking for licenses and medical certificates", "Secure, versioned storage with an audit trail"],
    features: [COMMON_FEATURES.dq, COMMON_FEATURES.drivers, COMMON_FEATURES.reminders, COMMON_FEATURES.vault],
    howTitle: "How it works",
    steps: [
      { title: "Add your drivers", body: "Names and key dates. We never ask for Social Security numbers." },
      { title: "Fill each driver's file", body: "Upload each item where it belongs. The checklist shows what's on file and what's missing." },
      { title: "Stay current", body: "Reminders go out before licenses and medical certificates expire." },
    ],
    plans: ["professional", "starter"],
    note: "The driver file checklist is an organizational tool covering records many carriers keep. It's pending review by a qualified compliance professional and doesn't state legal requirements for your operation.",
    faqs: [
      { q: "Which plan includes driver file tracking?", a: "Professional and above. Starter includes driver records, documents and reminders." },
      { q: "Can drivers upload their own documents?", a: "Yes. You can invite drivers with a driver role; they see and upload only their own documents." },
      { q: "Is the data secure?", a: "Files are stored privately with encryption at rest, scanned for malware and downloadable only through short-lived links by people in your account." },
    ],
  },
  "small-fleet-compliance": {
    slug: "small-fleet-compliance",
    adGroup: "Small fleet compliance",
    metaTitle: "Compliance tracking for small trucking fleets",
    metaDescription: "Drivers, trucks, trailers, documents and deadlines for fleets of 2 to 50 units. Team roles, reminders and reports. Free assessment.",
    eyebrow: "For small fleets",
    headline: "Compliance tracking that scales with your fleet.",
    subhead: "Give your office one place to manage drivers, trucks and trailers, assign tasks, collect documents and see what's coming due across the whole fleet.",
    bullets: ["Team roles for owners, fleet managers and drivers", "Fleet-wide calendar and overdue list", "CSV exports and printable reports"],
    features: [COMMON_FEATURES.tasks, COMMON_FEATURES.drivers, COMMON_FEATURES.vehicles, COMMON_FEATURES.dq, COMMON_FEATURES.vault, COMMON_FEATURES.reports],
    howTitle: "Get your fleet set up",
    steps: [
      { title: "Free assessment", body: "Answer questions about your operation for a preliminary topic list." },
      { title: "Add units and drivers", body: "Enter what you know today; every date becomes a reminder." },
      { title: "Invite your team", body: "Fleet managers and drivers get access limited to their role." },
    ],
    plans: ["professional", "starter"],
    faqs: [
      { q: "How is pricing calculated?", a: "Each plan has a monthly price that includes a set number of vehicles, with a listed price for each additional vehicle or driver. See the pricing page for current amounts." },
      { q: "What can each team member see?", a: "Owners see everything, including billing. Fleet managers work with drivers, vehicles, documents and tasks but have no billing access. Drivers only see their own documents and tasks." },
      { q: "Can I export my data?", a: "Yes, anytime, as CSV files from the Reports page." },
    ],
  },
  "trucking-compliance-checklist": {
    slug: "trucking-compliance-checklist",
    adGroup: "Trucking compliance checklist",
    metaTitle: "Trucking compliance checklist, personalized for your operation",
    metaDescription: "Get a free, personalized preliminary checklist based on how you operate, then track it with reminders and document storage.",
    eyebrow: "Free checklist",
    headline: "Get a trucking compliance checklist that fits how you operate.",
    subhead: "Which items apply depends on things like where you drive, what you haul and how heavy your vehicles are. Our free assessment asks those questions and gives you a preliminary list to review.",
    bullets: ["Free, about five minutes, no credit card", "Personalized to your answers, with links to official sources", "Turn it into reminders and a task list if you subscribe"],
    features: [COMMON_FEATURES.tasks, COMMON_FEATURES.reminders, COMMON_FEATURES.vault, COMMON_FEATURES.templates, COMMON_FEATURES.reports],
    howTitle: "Topics carriers commonly review",
    steps: [
      { title: "Company registration and authority", body: "Keeping USDOT registration details current and, for many for-hire carriers, operating authority and insurance filings." },
      { title: "Drivers", body: "License and medical certificate dates, driver qualification records and, for CDL drivers, drug and alcohol program items." },
      { title: "Vehicles and taxes", body: "Registration, periodic inspections and maintenance records, and where they apply, IFTA, IRP, UCR and heavy vehicle use tax." },
    ],
    plans: ["starter", "professional"],
    note: "This is general information, not legal advice. Which items apply to you depends on your specific operation; when we don't have enough information, we say so rather than guess.",
    official: { label: "FMCSA: Registration and compliance resources", href: "https://www.fmcsa.dot.gov/registration" },
    faqs: [
      { q: "Is the checklist really free?", a: "Yes. The assessment and its preliminary results are free. A subscription is only needed to track items, store documents and receive reminders." },
      { q: "Is the checklist legal advice?", a: "No. It's an informational starting point. For legal advice about your situation, consult a qualified professional." },
      { q: "Who makes TruckPilot Pro?", a: "TruckPilot Pro is an independent software company. We're not a government agency." },
    ],
  },
};

/** Plan entitlements that correspond to features available in the product today (shown on ad pages). */

export const AD_LANDING_SLUGS = Object.keys(AD_LANDING_PAGES);
