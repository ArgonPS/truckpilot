/** Course shells (DRAFT). Content requires professional review before publishing. */
const titles = [
  "Introduction to trucking compliance", "Starting a trucking company", "FMCSA and DOT regulations",
  "USDOT numbers and operating authority", "Driver qualification files", "New entrant safety audits",
  "Hours of service", "Electronic logging devices", "Drug and alcohol testing", "FMCSA Clearinghouse",
  "Vehicle maintenance", "Vehicle inspections", "Roadside inspections", "UCR registration",
  "IFTA fuel tax reporting", "IRP registration", "Trucking insurance", "Accident reporting",
  "Fleet safety management", "Regulatory recordkeeping", "Trucking business finances", "Freight factoring",
  "Fuel management", "Business profitability",
];

export const COURSES = titles.map((title, i) => ({
  slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  title,
  summary: `${title}: course outline pending content development and professional review.`,
  categoryNumber: i + 1,
}));
