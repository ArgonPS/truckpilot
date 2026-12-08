/**
 * Audience and topic landing page copy. Kept in code for Phase 1; moves to the admin CMS
 * (landing page editor) in Phase 4. Copy must stay accurate: no urgency tactics, no
 * government impersonation, no guarantees.
 */
export type IconKey = "users" | "truck" | "file" | "calendar" | "shield" | "graduation" | "clipboard" | "bell" | "search" | "folder" | "chart" | "building";

export interface LandingPage {
  slug: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  title: string;
  intro: string;
  problemsTitle: string;
  problems: { title: string; body: string }[];
  features: { icon: IconKey; title: string; body: string }[];
  checklistTitle: string;
  checklist: string[];
  faqTopic?: string;
  ctaTitle: string;
  disclaimer?: string;
}

export const LANDING_PAGES: Record<string, LandingPage> = {
  "owner-operators": {
    slug: "owner-operators",
    metaTitle: "Compliance software for owner-operators",
    metaDescription: "Keep your authority, documents, renewals and driver records organized in one simple dashboard built for owner-operators.",
    eyebrow: "For owner-operators",
    title: "Run your own authority without the paperwork pile-up.",
    intro: "You're the driver, dispatcher and back office. TruckPilot Pro keeps your registrations, documents and deadlines in one place so nothing slips while you're on the road.",
    problemsTitle: "Sound familiar?",
    problems: [
      { title: "Renewals sneak up on you", body: "Medical cards, registrations, inspections and filings all run on different calendars." },
      { title: "Documents live everywhere", body: "Glovebox, email, phone photos. Finding the right one at the right time takes too long." },
      { title: "Rules are hard to decode", body: "It isn't always clear which requirements apply to your specific operation." },
    ],
    features: [
      { icon: "bell", title: "Renewal reminders", body: "Email reminders ahead of the dates you track, on a schedule you control." },
      { icon: "folder", title: "Document storage", body: "Snap or upload documents and find them in seconds, stored privately and securely." },
      { icon: "search", title: "USDOT lookup", body: "See the public information on your USDOT record and when it was last retrieved." },
      { icon: "graduation", title: "Plain-English training", body: "Short courses that explain common requirements without the jargon." },
    ],
    checklistTitle: "Typical items owner-operators track",
    checklist: ["USDOT registration and biennial updates", "Operating authority and process agent", "Insurance certificates", "Medical certificate and CDL dates", "Annual vehicle inspection", "Fuel tax and registration records"],
    ctaTitle: "Get a clear picture of what applies to you.",
    disclaimer: "Which requirements apply depends on your operation. The assessment is preliminary and highlights items that may need professional review.",
  },
  "small-fleets": {
    slug: "small-fleets",
    metaTitle: "Fleet compliance management for small trucking companies",
    metaDescription: "Manage drivers, vehicles, qualification files and deadlines across your small fleet from one dashboard.",
    eyebrow: "For small fleets",
    title: "Every driver, truck and deadline in one dashboard.",
    intro: "As your fleet grows, so does the paperwork. TruckPilot Pro gives owners and fleet managers a shared, organized view of compliance across every driver and vehicle.",
    problemsTitle: "Where small fleets lose time",
    problems: [
      { title: "Spreadsheets break down", body: "Tracking expirations for multiple drivers and units in spreadsheets is error-prone." },
      { title: "Files go incomplete", body: "Driver qualification files and maintenance records drift out of date between hires." },
      { title: "No single owner", body: "Without a compliance department, tasks fall between the cracks." },
    ],
    features: [
      { icon: "users", title: "Driver management", body: "Profiles, license and medical dates, training status and qualification checklists." },
      { icon: "truck", title: "Vehicle management", body: "Registrations, inspections, maintenance history and mileage per unit." },
      { icon: "clipboard", title: "Task assignment", body: "Assign tasks to fleet managers and drivers with due dates and history." },
      { icon: "chart", title: "Readiness overview", body: "A checklist-completion indicator shows where to focus next." },
    ],
    checklistTitle: "What fleets organize in TruckPilot Pro",
    checklist: ["Driver qualification files", "Medical certificate and CDL expirations", "Annual MVR reviews", "Vehicle inspections and maintenance", "Drug and alcohol program records", "Insurance and registration documents"],
    ctaTitle: "See how organized your fleet's records are today.",
  },
  "new-trucking-companies": {
    slug: "new-trucking-companies",
    metaTitle: "Compliance setup for new trucking companies",
    metaDescription: "Starting a trucking company? Get organized from day one with a clear checklist of the records new carriers typically need.",
    eyebrow: "For new trucking companies",
    title: "Start your trucking company on the right foot.",
    intro: "New carriers face a lot of firsts: registrations, insurance filings, driver files and the new entrant period. TruckPilot Pro turns it into a step-by-step checklist.",
    problemsTitle: "The first year is the hardest",
    problems: [
      { title: "So many steps", body: "Registrations, authority, insurance and records all have to come together." },
      { title: "Unclear order", body: "It's hard to know which step comes first and what depends on what." },
      { title: "New entrant monitoring", body: "New carriers are monitored during their first period of operation, which can include a safety audit." },
    ],
    features: [
      { icon: "clipboard", title: "Guided checklist", body: "A personalized list of records and tasks based on how you plan to operate." },
      { icon: "shield", title: "Audit preparation tools", body: "Organize the records commonly reviewed during a new entrant safety audit." },
      { icon: "graduation", title: "Starter courses", body: "Learn the basics of starting and running a compliant operation." },
      { icon: "building", title: "Guided setup", body: "A step-by-step setup checklist, CSV import for drivers and vehicles, and help articles for every step." },
    ],
    checklistTitle: "Records new carriers typically organize",
    checklist: ["USDOT number and registration details", "Operating authority (if for-hire interstate)", "Process agent designation", "Insurance filings", "Driver qualification files", "Drug and alcohol program enrollment (if CDL drivers)"],
    ctaTitle: "Build your first-year compliance plan.",
    disclaimer: "Many registrations can be completed directly with FMCSA and other agencies, sometimes at no cost. TruckPilot Pro is an independent private service.",
  },
  "safety-audit-preparation": {
    slug: "safety-audit-preparation",
    metaTitle: "Safety audit preparation for trucking companies",
    metaDescription: "Organize the records commonly reviewed in a safety audit with a readiness checklist, gap list and exportable document package.",
    eyebrow: "Safety Audit Center",
    title: "Walk into your safety audit organized.",
    intro: "Use an audit-readiness checklist to gather driver, vehicle, hours-of-service and program records, spot gaps early and export an indexed package.",
    problemsTitle: "Why audits feel stressful",
    problems: [
      { title: "Records are scattered", body: "Auditors ask for documents across many categories at once." },
      { title: "Gaps found too late", body: "Missing items are often discovered the week of the audit." },
      { title: "No clear checklist", body: "It's hard to know what a complete set of records looks like." },
    ],
    features: [
      { icon: "clipboard", title: "Readiness checklist", body: "A configurable checklist covering commonly reviewed record categories." },
      { icon: "search", title: "Missing evidence", body: "See which checklist items don't yet have supporting documents." },
      { icon: "folder", title: "Exportable package", body: "Generate an organized package of selected records with an index." },
      { icon: "users", title: "Audit document package", body: "Download your current records as an organized, indexed ZIP file." },
    ],
    checklistTitle: "Record areas commonly reviewed",
    checklist: ["Driver qualification files", "Hours-of-service records", "Drug and alcohol testing program", "Vehicle inspection and maintenance records", "Insurance and financial responsibility", "Accident register"],
    ctaTitle: "Find your gaps before an auditor does.",
    disclaimer: "TruckPilot Pro helps you prepare and organize records. We cannot guarantee the outcome of any official safety audit.",
  },
  "driver-qualification-files": {
    slug: "driver-qualification-files",
    metaTitle: "Driver qualification file management",
    metaDescription: "Build and maintain driver qualification files with checklists, document storage and expiration reminders.",
    eyebrow: "Driver qualification files",
    title: "Complete, current DQ files for every driver.",
    intro: "Keep each driver's qualification file organized with a checklist, private document storage and reminders before items expire.",
    problemsTitle: "DQ files are easy to let slip",
    problems: [
      { title: "Many items per driver", body: "Applications, record checks, medical certificates and more for every driver." },
      { title: "Different expiration cycles", body: "Some items are one-time, some annual, some tied to certificate dates." },
      { title: "Turnover adds work", body: "Each new hire starts a new file from scratch." },
    ],
    features: [
      { icon: "clipboard", title: "Configurable checklist", body: "A qualification checklist per driver, maintained by our reviewed rule set." },
      { icon: "calendar", title: "Expiration tracking", body: "Track license, medical certificate and review dates in one calendar." },
      { icon: "folder", title: "Secure storage", body: "Private storage with access limited to authorized team members." },
      { icon: "bell", title: "Reminders", body: "Owners, managers and drivers get reminders before dates pass." },
    ],
    checklistTitle: "Items commonly found in a DQ file",
    checklist: ["Employment application", "Motor vehicle record inquiries", "Road test certificate or equivalent", "Medical examiner's certificate", "Annual driving record review", "Previous employer safety performance history"],
    ctaTitle: "See how complete your DQ files are.",
    disclaimer: "Requirements vary by operation. Checklist items reflect rules reviewed by qualified professionals before activation.",
  },
  "dot-compliance-training": {
    slug: "dot-compliance-training",
    metaTitle: "DOT compliance training for drivers and owners",
    metaDescription: "Plain-English trucking compliance courses with quizzes, progress tracking and completion certificates.",
    eyebrow: "Training Academy",
    title: "Compliance training your team will actually finish.",
    intro: "Short, practical courses on the topics owners and drivers ask about most, with quizzes and progress tracking built in.",
    problemsTitle: "Training shouldn't be a chore",
    problems: [
      { title: "Dense source material", body: "Regulations are written for lawyers, not drivers." },
      { title: "Hard to track", body: "Knowing who completed what, and when, is a job in itself." },
      { title: "Generic courses", body: "Many courses don't speak to small carriers and owner-operators." },
    ],
    features: [
      { icon: "graduation", title: "Self-paced courses", body: "Short lessons and quizzes on topics like DQ files, hours of service, inspections and audits, with more being added." },
      { icon: "chart", title: "Progress tracking", body: "See course progress and completion history for every team member." },
      { icon: "clipboard", title: "Quizzes", body: "Check understanding at the end of each chapter." },
      { icon: "file", title: "Completion certificates", body: "Certificates of completion issued by TruckPilot Pro." },
    ],
    checklistTitle: "Popular course topics",
    checklist: ["Hours of service", "Driver qualification files", "Vehicle inspections", "Drug and alcohol testing", "New entrant safety audits", "Trucking business finances"],
    ctaTitle: "Start with a free assessment and course recommendations.",
    disclaimer: "TruckPilot Pro completion certificates are not government accreditation or official certification.",
  },
};
