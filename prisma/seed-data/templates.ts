/**
 * Generic record-keeping forms. They organize information the customer already has; they are samples to
 * adapt, not regulator-issued forms, and they make no claim that using them meets a requirement.
 */
export const DOCUMENT_TEMPLATES = [
  {
    key: "driver-application", title: "Driver application for employment", category: "DRIVER_QUALIFICATION", sortOrder: 10,
    summary: "Collects a driver applicant's contact details, licenses, driving experience and employment history.",
    body: {
      intro: "Use this as a starting point for your application. Compare it against the current regulations before relying on it, and do not collect Social Security numbers in TruckPilot Pro.",
      sections: [
        { heading: "Applicant", fields: [{ label: "Full legal name", lines: 1 }, { label: "Date of birth", lines: 1 }, { label: "Current address (and addresses for the past 3 years)", lines: 3 }, { label: "Phone and email", lines: 1 }] },
        { heading: "Licenses held", table: { columns: ["State", "License number", "Class", "Endorsements", "Expires"], rows: 4 } },
        { heading: "Driving experience", table: { columns: ["Equipment type", "From", "To", "Approx. miles"], rows: 4 } },
        { heading: "Accident record (past 3 years)", table: { columns: ["Date", "Nature", "Fatalities", "Injuries"], rows: 4 } },
        { heading: "Traffic convictions (past 3 years)", table: { columns: ["Date", "Location", "Charge", "Penalty"], rows: 4 } },
        { heading: "Employment history", text: "List each employer, starting with the most recent.", table: { columns: ["Employer and address", "From", "To", "Position", "Reason for leaving"], rows: 8 } },
        { heading: "Licenses denied, suspended or revoked", fields: [{ label: "Details, if any", lines: 2 }] },
        { heading: "Applicant certification", text: "I certify that this application was completed by me and that the information is true and complete to the best of my knowledge." },
      ],
      signature: true,
    },
  },
  {
    key: "annual-driving-record-review", title: "Annual driving record review", category: "DRIVER_QUALIFICATION", sortOrder: 20,
    summary: "Records the yearly review of a driver's motor vehicle record and the reviewer's notes.",
    body: {
      intro: "Attach the driving record you reviewed to the driver's file in TruckPilot Pro.",
      sections: [
        { heading: "Driver", fields: [{ label: "Driver name", lines: 1 }, { label: "License number and state", lines: 1 }] },
        { heading: "Review", fields: [{ label: "Date of driving record reviewed", lines: 1 }, { label: "Reviewer name and title", lines: 1 }, { label: "Notes on violations or findings", lines: 4 }] },
        { heading: "Outcome", checklist: ["No action needed", "Discussed with driver", "Further action taken (describe in notes)"] },
      ],
      signature: true,
    },
  },
  {
    key: "vehicle-maintenance-log", title: "Vehicle inspection, repair and maintenance log", category: "MAINTENANCE_RECORD", sortOrder: 30,
    summary: "One log per vehicle for scheduled maintenance, inspections and repairs.",
    body: {
      intro: "Keep one log per vehicle. Upload completed pages to the vehicle's documents.",
      sections: [
        { heading: "Vehicle", fields: [{ label: "Unit number, make and year", lines: 1 }, { label: "VIN", lines: 1 }, { label: "Owner (if leased)", lines: 1 }] },
        { heading: "Service record", table: { columns: ["Date", "Odometer", "Work performed", "By", "Next due"], rows: 18 } },
      ],
      signature: false,
    },
  },
  {
    key: "driver-vehicle-inspection-report", title: "Driver vehicle inspection report", category: "INSPECTION_REPORT", sortOrder: 40,
    summary: "End-of-day inspection checklist with space for defects and repair certification.",
    body: {
      intro: "A general checklist. Your ELD or inspection app may already produce these reports.",
      sections: [
        { heading: "Trip", fields: [{ label: "Date, unit number and trailer number(s)", lines: 1 }, { label: "Odometer", lines: 1 }] },
        { heading: "Items inspected", checklist: ["Service brakes and trailer brake connections", "Parking brake", "Steering mechanism", "Lighting devices and reflectors", "Tires", "Horn", "Windshield wipers", "Rear vision mirrors", "Coupling devices", "Wheels and rims", "Emergency equipment"] },
        { heading: "Defects found", fields: [{ label: "Describe any defect", lines: 4 }] },
        { heading: "Repairs", checklist: ["Defects corrected", "Defects need not be corrected for safe operation"], fields: [{ label: "Mechanic name and date", lines: 1 }] },
      ],
      signature: true,
    },
  },
  {
    key: "accident-register", title: "Accident register", category: "SAFETY_AUDIT", sortOrder: 50,
    summary: "A running list of accidents with date, location, driver and outcome.",
    body: {
      intro: "Record each accident as it happens. Keep supporting reports in Documents.",
      sections: [
        { heading: "Register", table: { columns: ["Date", "City and state", "Driver", "Injuries", "Fatalities", "Hazmat released"], rows: 20 } },
      ],
      signature: false,
    },
  },
  {
    key: "clearinghouse-query-log", title: "Drug and Alcohol Clearinghouse query log", category: "DRIVER_QUALIFICATION", sortOrder: 60,
    summary: "Tracks pre-employment and annual Clearinghouse queries and consent forms.",
    body: {
      intro: "Use this to keep track of queries you run in the Clearinghouse. Queries are run on the official FMCSA Clearinghouse website, not in TruckPilot Pro.",
      sections: [
        { heading: "Query record", table: { columns: ["Driver", "Query type", "Date run", "Consent on file", "Result", "Run by"], rows: 18 } },
      ],
      signature: false,
    },
  },
  {
    key: "hours-of-service-supporting-documents", title: "Hours-of-service supporting documents checklist", category: "GENERAL", sortOrder: 70,
    summary: "A checklist for gathering trip records that support drivers' records of duty status.",
    body: {
      intro: "Gather what applies to your operation for the period you are reviewing.",
      sections: [
        { heading: "Period", fields: [{ label: "Driver and date range", lines: 1 }] },
        { heading: "Documents gathered", checklist: ["Records of duty status (ELD export or logs)", "Bills of lading or shipping documents", "Dispatch records or trip sheets", "Expense receipts (fuel, tolls, lodging)", "Payroll or settlement records"] },
        { heading: "Notes", fields: [{ label: "Notes", lines: 4 }] },
      ],
      signature: false,
    },
  },
] as const;
