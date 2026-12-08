/**
 * Training academy starter content. Educational summaries written from the official sources listed on
 * each course (checked December 2026). They are NOT legal advice and have not yet been reviewed by a
 * qualified compliance professional: the app shows that until an admin records a reviewer
 * (Admin → Academy). Every regulatory statement links to its source so learners can verify it.
 */
export type SeedQuestion = { id: string; prompt: string; options: string[]; correctIndex: number; explanation: string };
export type SeedCourse = {
  slug: string; title: string; summary: string; level: string; estimatedMinutes: number; audience: "all" | "owners" | "drivers";
  regulatory: boolean; sources: { label: string; url: string }[];
  modules: { title: string; lessons: { title: string; body: string }[]; quiz?: { title: string; passingScore: number; questions: SeedQuestion[] } }[];
};

export const ACADEMY_COURSES: SeedCourse[] = [
  {
    slug: "getting-started-with-truckpilot-pro",
    title: "Getting started with TruckPilot Pro",
    summary: "Set up your company, add drivers and trucks, upload documents and let reminders do the rest.",
    level: "beginner", estimatedMinutes: 15, audience: "all", regulatory: false,
    sources: [],
    modules: [
      {
        title: "Your workspace",
        lessons: [
          {
            title: "How TruckPilot Pro is organized",
            body: `TruckPilot Pro keeps your compliance records in one place and turns dates into tasks and reminders.

## The main areas
- **Overview** shows what's due, what needs attention and your setup progress.
- **Compliance Center** is your task list. Tasks come from the dates on your drivers, vehicles and documents, plus tasks you add yourself.
- **Drivers** and **Vehicles** hold each record, its documents and its history.
- **Documents** is your private vault. Files are scanned for malware before anyone can open them.
- **Calendar** shows every deadline by month.

## What "readiness" means
The readiness figure counts completed checklist items. It is not a safety rating and it doesn't mean you are compliant with any regulation.`,
          },
          {
            title: "Adding drivers, vehicles and documents",
            body: `## Drivers and vehicles
Add them one by one, or import a CSV from **Drivers → Import** or **Vehicles → Import**. Fill in expiration dates where you have them: license, medical certificate, registration, annual inspection. Each date becomes a task with reminders.

## Documents
Drag files into the uploader on the Documents page, a driver page or a vehicle page. You can upload PDFs and photos (JPG, PNG, WEBP, HEIC) up to 25 MB.
- Add an expiration date so the document shows up in reminders.
- Upload a newer copy as a **new version** so the history stays together.
- If your company turned on AI suggestions, TruckPilot Pro suggests the type and expiration date. Nothing changes until you confirm it.`,
          },
          {
            title: "Reminders, team and help",
            body: `## Reminders
Reminder emails go out before and after due dates. Each person can turn reminder emails off in **Settings → Notifications**.

## Your team
Owners can invite fleet managers and drivers from **Settings → Team**, limit a fleet manager to specific drivers and trucks, and adjust what each person can do.

## Getting help
Search the help center or ask the assistant in **Help & Support**. The assistant answers only from our published help articles and tells you when it doesn't know. You can always open a ticket.`,
          },
        ],
        quiz: {
          title: "Check your understanding", passingScore: 80,
          questions: [
            { id: "q1", prompt: "Where do most tasks in the Compliance Center come from?", options: ["A government database", "Dates on your drivers, vehicles and documents, plus tasks you add", "A TruckPilot Pro specialist", "Random selection"], correctIndex: 1, explanation: "Tasks are generated from your own records and from tasks you create." },
            { id: "q2", prompt: "What does the readiness figure measure?", options: ["Your FMCSA safety rating", "Whether you will pass an audit", "How much of your checklist is complete", "Your insurance score"], correctIndex: 2, explanation: "Readiness is checklist completion only. It is not a rating or a legal finding." },
            { id: "q3", prompt: "What happens when AI suggests an expiration date for a document?", options: ["It is saved automatically", "Nothing changes until you confirm it", "It is sent to FMCSA", "The document is deleted"], correctIndex: 1, explanation: "AI suggestions are only applied after a person confirms them." },
            { id: "q4", prompt: "When can a newly uploaded file be downloaded?", options: ["Immediately", "After the malware scan finds it clean", "After 24 hours", "Only by the owner"], correctIndex: 1, explanation: "Files stay unavailable until the scan is clean." },
          ],
        },
      },
    ],
  },
  {
    slug: "driver-qualification-files",
    title: "Driver qualification files",
    summary: "What goes in a driver qualification (DQ) file under 49 CFR 391.51, and how long to keep it.",
    level: "beginner", estimatedMinutes: 25, audience: "owners", regulatory: true,
    sources: [
      { label: "49 CFR 391.51 – General requirements for driver qualification files (eCFR)", url: "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-391/subpart-F/section-391.51" },
      { label: "FMCSA Safety Planner: Driver qualification checklist", url: "https://csa.fmcsa.dot.gov/SafetyPlanner/documents/Forms/Driver Qualification Checklist_508.pdf" },
    ],
    modules: [
      {
        title: "Building the file",
        lessons: [
          {
            title: "Why the DQ file matters",
            body: `Motor carriers subject to the Federal Motor Carrier Safety Regulations keep a driver qualification file for each driver they use. The file shows that the driver was checked before driving and is re-checked over time.

Auditors and investigators commonly review DQ files, so keeping them complete and organized is one of the most practical things a small carrier can do.

This course summarizes [49 CFR 391.51](https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-391/subpart-F/section-391.51). Always check the current regulation text, and ask a qualified professional about your specific situation.`,
          },
          {
            title: "What the file contains",
            body: `Section 391.51(b) lists the items. In short:

1. The driver's **employment application** (391.21).
2. The **motor vehicle record (MVR)** from each state where the driver held a license in the past three years, obtained when hiring (391.23).
3. The **road test certificate**, or a license or certificate accepted in place of the road test (391.31, 391.33).
4. The MVR from the **annual driver record inquiry** (391.25(a)).
5. A **note on the annual review** of the driver's record (391.25(c)(2)).
6. The **medical examiner's certificate** or a legible copy (391.43). For CDL holders, the CDLIS MVR showing medical certification status, and any medical variance documents.
7. A **Skill Performance Evaluation certificate** or medical exemption document, if the driver has one.
8. A **note verifying the medical examiner** is listed on the National Registry of Certified Medical Examiners, where it applies.

Carriers also investigate a new driver's **safety performance history** with previous employers (391.23(d)) and run **Clearinghouse queries** for CDL drivers. Those records are often kept alongside the DQ file.`,
          },
          {
            title: "How long to keep it",
            body: `Under 391.51(c), keep the DQ file for as long as you employ the driver **plus three years** after the driver leaves.

Under 391.51(d), some items can be removed **three years after they were made**: the annual MVR, the annual review note, the medical certificate, related CDLIS records and variances, and the National Registry verification note. The application, hiring MVR and road test documents stay for the life of the file.

## In TruckPilot Pro
Open a driver and use the **DQ checklist**. Upload each item next to its line, and add expiration dates (for example, the medical certificate) so reminders go out before they lapse.`,
          },
        ],
        quiz: {
          title: "DQ file quiz", passingScore: 80,
          questions: [
            { id: "q1", prompt: "Which regulation lists the contents of the driver qualification file?", options: ["49 CFR 395.8", "49 CFR 391.51", "49 CFR 382.701", "49 CFR 396.17"], correctIndex: 1, explanation: "391.51(b) lists what the file must include." },
            { id: "q2", prompt: "How often is a driver's record (MVR) reviewed under 391.25?", options: ["Every month", "At least once every 12 months", "Every five years", "Only at hiring"], correctIndex: 1, explanation: "391.25 requires an annual inquiry and review." },
            { id: "q3", prompt: "How long must the DQ file be kept after the driver leaves?", options: ["30 days", "One year", "Three years", "It can be discarded immediately"], correctIndex: 2, explanation: "391.51(c): for the duration of employment plus three years." },
            { id: "q4", prompt: "Which item may be removed three years after it was made?", options: ["The employment application", "The road test certificate", "The annual MVR", "The hiring MVR"], correctIndex: 2, explanation: "391.51(d) allows removal of the annual MVR and some other periodic items after three years." },
            { id: "q5", prompt: "For a CDL driver, what shows medical certification status?", options: ["The ELD", "The CDLIS motor vehicle record", "The bill of lading", "The IFTA return"], correctIndex: 1, explanation: "For CDL holders the CDLIS MVR carries medical certification status." },
          ],
        },
      },
    ],
  },
  {
    slug: "hours-of-service-basics",
    title: "Hours of service basics",
    summary: "The main driving and on-duty limits for property-carrying drivers, explained in plain English.",
    level: "beginner", estimatedMinutes: 20, audience: "all", regulatory: true,
    sources: [
      { label: "FMCSA: Summary of hours of service regulations", url: "https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations" },
      { label: "49 CFR 395.3 – Maximum driving time for property-carrying vehicles (eCFR)", url: "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.3/" },
    ],
    modules: [
      {
        title: "The daily and weekly limits",
        lessons: [
          {
            title: "Daily limits",
            body: `These are the limits FMCSA summarizes for **property-carrying** drivers. Passenger carriers have different rules.

- **11-hour driving limit:** up to 11 hours of driving after 10 consecutive hours off duty.
- **14-hour limit:** no driving beyond the 14th consecutive hour after coming on duty, following 10 hours off. Off-duty time during the day does not extend the 14 hours.
- **30-minute break:** required after 8 cumulative hours of driving without at least a 30-minute interruption. Any 30 consecutive minutes not driving (off duty, sleeper berth or on duty not driving) counts.

Source: [FMCSA summary of hours of service](https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations).`,
          },
          {
            title: "Weekly limits, restarts and exceptions",
            body: `- **60/70-hour limit:** no driving after 60 hours on duty in 7 consecutive days, or 70 hours in 8 days, depending on the carrier's schedule. Taking **34 or more consecutive hours off** restarts the 7/8-day period.
- **Sleeper berth provision:** the 10 hours off can be split, with at least 7 consecutive hours in the sleeper berth and a separate period of at least 2 hours. Neither period counts against the 14-hour window when used this way.
- **Adverse driving conditions:** the 11-hour and 14-hour limits can be extended by up to 2 hours when unexpected conditions occur.
- **Short-haul exception:** drivers who stay within 150 air-miles of their normal work reporting location and return within 14 hours are exempt from the record-of-duty-status (log) requirements, but must still meet the time limits and keep time records.

These summaries leave out details. Check [49 CFR 395](https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.3/) and talk to a qualified professional about your operation.`,
          },
        ],
        quiz: {
          title: "Hours of service quiz", passingScore: 80,
          questions: [
            { id: "q1", prompt: "After 10 consecutive hours off duty, how many hours may a property-carrying driver drive?", options: ["8", "10", "11", "14"], correctIndex: 2, explanation: "The 11-hour driving limit." },
            { id: "q2", prompt: "Does a lunch break extend the 14-hour window?", options: ["Yes, always", "No, off-duty time does not extend it", "Only on weekends", "Only for owner-operators"], correctIndex: 1, explanation: "Off-duty time does not extend the 14-hour period." },
            { id: "q3", prompt: "When is a 30-minute break required?", options: ["After 4 hours on duty", "After 8 cumulative hours of driving without a 30-minute interruption", "Every 2 hours", "Never"], correctIndex: 1, explanation: "The break is tied to 8 cumulative hours of driving." },
            { id: "q4", prompt: "How long must a driver be off duty to restart the 60/70-hour period?", options: ["10 hours", "24 hours", "34 hours", "48 hours"], correctIndex: 2, explanation: "34 or more consecutive hours off restarts the period." },
            { id: "q5", prompt: "What is the radius for the short-haul exception?", options: ["50 air-miles", "100 air-miles", "150 air-miles", "300 air-miles"], correctIndex: 2, explanation: "150 air-miles of the normal work reporting location, returning within 14 hours." },
          ],
        },
      },
    ],
  },
  {
    slug: "drug-and-alcohol-testing-and-clearinghouse",
    title: "Drug and alcohol testing and the Clearinghouse",
    summary: "The testing program CDL drivers need under 49 CFR part 382, and when employers query the Clearinghouse.",
    level: "beginner", estimatedMinutes: 25, audience: "owners", regulatory: true,
    sources: [
      { label: "49 CFR part 382 subpart G – Clearinghouse (eCFR)", url: "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-382/subpart-G" },
      { label: "FMCSA: What is the annual requirement for employee queries?", url: "https://www.fmcsa.dot.gov/regulations/drug-alcohol-testing/what-annual-requirement-employee-queries-and-how-it-tracked" },
      { label: "FMCSA Clearinghouse: Queries and consent requests", url: "https://clearinghouse.fmcsa.dot.gov/FAQ/Topics/queries-and-consent-requests" },
    ],
    modules: [
      {
        title: "Testing program basics",
        lessons: [
          {
            title: "Who is covered and which tests apply",
            body: `Part 382 applies to employers of drivers who operate commercial motor vehicles that require a **commercial driver's license (CDL)**, and to those drivers. An owner-operator who employs themselves is both the employer and the driver.

The main test types are:
- **Pre-employment:** a verified negative drug test result before the driver first performs safety-sensitive functions.
- **Random:** unannounced testing at the minimum annual rates FMCSA publishes each year. Owner-operators typically join a consortium or third-party administrator (C/TPA) so they are in a random pool.
- **Post-accident:** after certain crashes, within set time limits.
- **Reasonable suspicion:** based on a trained supervisor's specific observations.
- **Return-to-duty and follow-up:** after a violation, under a substance abuse professional's plan.

Check the current rules in [49 CFR part 382](https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-382/subpart-G).`,
          },
          {
            title: "The Clearinghouse",
            body: `The Drug and Alcohol Clearinghouse is FMCSA's online database of CDL drug and alcohol program violations.

## Employer queries
- **Before hiring** a CDL driver, run a **full query**. The driver must give consent in the Clearinghouse.
- **At least once a year**, run a query on **each CDL driver you currently employ**. A limited query is allowed with the driver's general consent; if it shows information, a full query follows. FMCSA describes the annual requirement on its [annual query page](https://www.fmcsa.dot.gov/regulations/drug-alcohol-testing/what-annual-requirement-employee-queries-and-how-it-tracked).
- Keep a record of each query.

## In TruckPilot Pro
Record each driver's last Clearinghouse query date on the driver page. A yearly task and reminder are created from it, and you can attach the query record as evidence.`,
          },
        ],
        quiz: {
          title: "Testing and Clearinghouse quiz", passingScore: 80,
          questions: [
            { id: "q1", prompt: "Which drivers does part 382 cover?", options: ["All drivers of any vehicle", "Drivers of vehicles that require a CDL", "Only hazmat drivers", "Only drivers over 60"], correctIndex: 1, explanation: "Part 382 applies to CDL-required operations." },
            { id: "q2", prompt: "Before a new CDL driver first performs safety-sensitive functions, the employer needs:", options: ["A verified negative pre-employment drug test result", "A random test", "A post-accident test", "Nothing"], correctIndex: 0, explanation: "A verified negative pre-employment drug test result is required first." },
            { id: "q3", prompt: "How often must employers query the Clearinghouse for current CDL drivers?", options: ["Every month", "At least once a year", "Every five years", "Only after an accident"], correctIndex: 1, explanation: "At least annually for each driver employed." },
            { id: "q4", prompt: "What kind of query is required before hiring a CDL driver?", options: ["A limited query", "A full query", "No query", "A state MVR only"], correctIndex: 1, explanation: "Pre-employment requires a full query, with the driver's consent." },
          ],
        },
      },
    ],
  },
  {
    slug: "vehicle-inspection-and-maintenance-records",
    title: "Vehicle inspection and maintenance records",
    summary: "Periodic inspections, driver vehicle inspection reports and the maintenance records to keep under 49 CFR part 396.",
    level: "beginner", estimatedMinutes: 20, audience: "all", regulatory: true,
    sources: [
      { label: "49 CFR part 396 – Inspection, repair, and maintenance (eCFR)", url: "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-396" },
    ],
    modules: [
      {
        title: "Inspections and records",
        lessons: [
          {
            title: "Annual (periodic) inspections",
            body: `Under 49 CFR 396.17, each commercial motor vehicle must pass a **periodic inspection at least once every 12 months**. Proof of the inspection, such as a report or decal, is kept on the vehicle, and the inspection report is kept for **14 months** (396.21).

## In TruckPilot Pro
Record each inspection on the vehicle page and set the next due date. A task and reminders are created automatically, and the inspection report can be attached as a document.`,
          },
          {
            title: "Driver vehicle inspection reports",
            body: `Under 396.11, drivers prepare a **driver vehicle inspection report (DVIR)** at the end of each day's work. For property-carrying vehicles, a written report is required when a defect or deficiency is found or reported. Defects that affect safe operation must be repaired, or determined not to need repair, before the vehicle is driven again, and that is certified on the report.

Before driving, a driver must be satisfied the vehicle is in safe operating condition and review the last DVIR (396.13).`,
          },
          {
            title: "Maintenance records",
            body: `Under 396.3, carriers systematically inspect, repair and maintain their vehicles and keep records for each vehicle they control for 30 days or more, including:
- identification of the vehicle (unit number, make, serial number, year, tire size, owner if not the carrier);
- a schedule showing the type and due date of inspections and maintenance;
- a record of inspections, repairs and maintenance with dates and what was done.

Keep these records **for one year** where the vehicle is housed or maintained, and **for six months after the vehicle leaves your control**.

Check the current text of [part 396](https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-396) for details and exceptions.`,
          },
        ],
        quiz: {
          title: "Inspections and maintenance quiz", passingScore: 80,
          questions: [
            { id: "q1", prompt: "How often must a CMV pass a periodic inspection?", options: ["Every 6 months", "At least every 12 months", "Every 24 months", "Only when sold"], correctIndex: 1, explanation: "396.17: at least once every 12 months." },
            { id: "q2", prompt: "How long is the periodic inspection report kept?", options: ["30 days", "6 months", "14 months", "10 years"], correctIndex: 2, explanation: "396.21: 14 months." },
            { id: "q3", prompt: "For property carriers, when is a written DVIR required?", options: ["Never", "When a defect or deficiency is found or reported", "Only on Fridays", "Only for trailers"], correctIndex: 1, explanation: "396.11: a written report when a defect is found or reported." },
            { id: "q4", prompt: "How long are maintenance records kept after a vehicle leaves your control?", options: ["Not at all", "Six months", "Three years", "Forever"], correctIndex: 1, explanation: "396.3(c): one year while in service, six months after it leaves." },
          ],
        },
      },
    ],
  },
  {
    slug: "preparing-for-a-new-entrant-safety-audit",
    title: "Preparing for a new entrant safety audit",
    summary: "What the New Entrant Safety Assurance Program is and how to organize the records an auditor typically asks for.",
    level: "intermediate", estimatedMinutes: 25, audience: "owners", regulatory: true,
    sources: [
      { label: "FMCSA: New Entrant Safety Assurance Program", url: "https://www.fmcsa.dot.gov/safety/new-entrant-safety-assurance-program" },
      { label: "49 CFR part 385 subpart D – New entrant safety assurance process (eCFR)", url: "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-385/subpart-D" },
    ],
    modules: [
      {
        title: "The program and the audit",
        lessons: [
          {
            title: "How the program works",
            body: `New motor carriers enter FMCSA's [New Entrant Safety Assurance Program](https://www.fmcsa.dot.gov/safety/new-entrant-safety-assurance-program). During the new entrant period, FMCSA monitors the carrier and conducts a **safety audit**, generally within the first 12 months of operation for property carriers.

The audit reviews safety management records. FMCSA schedules it and contacts you; TruckPilot Pro does not know or predict your audit date or outcome.

Part 385 lists violations that cause a carrier to fail the audit automatically. Examples include not having a drug and alcohol testing program in place where one is required, using a driver without a valid CDL or a medically unqualified driver, operating a vehicle placed out of service before it is repaired, and not having required insurance. Read the full list in [part 385](https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-385/subpart-D) and its appendix.`,
          },
          {
            title: "Records auditors commonly review",
            body: `Auditors commonly look at these areas. Organize each before the audit:
- **Driver qualification files** for each driver (see the DQ files course).
- **Drug and alcohol program** records: policy, C/TPA enrollment, test results, Clearinghouse queries.
- **Hours of service** records and supporting documents.
- **Vehicle maintenance** files, periodic inspection reports and DVIRs.
- **Insurance** (financial responsibility) documents.
- **Accident register** and related records, if any crashes occurred.

## In TruckPilot Pro
Open **Audit Preparation** and create a workspace. It builds a checklist from your drivers, vehicles and documents, shows what's on file and what's missing, and lets you download an indexed ZIP of your current documents to share.`,
          },
        ],
        quiz: {
          title: "New entrant quiz", passingScore: 80,
          questions: [
            { id: "q1", prompt: "Who schedules the new entrant safety audit?", options: ["TruckPilot Pro", "FMCSA", "Your insurance company", "Your ELD provider"], correctIndex: 1, explanation: "FMCSA schedules the audit and contacts the carrier." },
            { id: "q2", prompt: "Which of these is an example of an automatic-failure item listed in part 385?", options: ["Using a driver without a valid CDL where one is required", "Having a messy office", "Using paper logs", "Late IFTA filing"], correctIndex: 0, explanation: "Using a driver without a valid CDL is among the listed violations." },
            { id: "q3", prompt: "Does organizing your records in software guarantee you pass?", options: ["Yes", "No, the outcome depends on FMCSA's review of your actual compliance", "Only on the Professional plan", "Only if you pay extra"], correctIndex: 1, explanation: "No tool can guarantee an audit outcome." },
          ],
        },
      },
    ],
  },
];
