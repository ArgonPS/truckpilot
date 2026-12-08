/**
 * Brand configuration. Change the product name, legal entity and contact details here;
 * every page reads from this object. Prices and plan features are NOT here: they live in the
 * database and are edited in the admin console.
 */
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "TruckPilot Pro",
  legalName: process.env.NEXT_PUBLIC_BRAND_LEGAL_NAME ?? "TruckPilot Pro, Inc. (placeholder legal entity)",
  tagline: "Self-service trucking compliance software.",
  description:
    "Manage your DOT obligations, drivers, vehicles, documents and compliance deadlines from one centralized platform.",
  /** Intended production domain. The app URL itself always comes from NEXT_PUBLIC_APP_URL. */
  domain: "truckpilotpro.com",
  productionUrl: "https://truckpilotpro.com",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@truckpilotpro.com",
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  independenceNotice:
    "TruckPilot Pro is an independent private company. We are not affiliated with, endorsed by, or acting on behalf of the U.S. Department of Transportation (DOT), the Federal Motor Carrier Safety Administration (FMCSA), or any government agency. Many government registrations and updates can be completed directly with the agency, often at no cost.",
} as const;

export type Brand = typeof brand;
