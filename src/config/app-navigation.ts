import type { OrgPermission } from "@/server/auth/permissions";

export type AppNavIcon =
  | "overview" | "compliance" | "drivers" | "vehicles" | "documents" | "calendar" | "monitoring" | "audit"
  | "academy" | "services" | "partners" | "messages" | "billing" | "settings" | "help";

export interface AppNavItem {
  href: string;
  label: string;
  icon: AppNavIcon;
  permission?: OrgPermission;
  /** Modules not yet released render as disabled "Soon" items instead of placeholder pages. */
  available: boolean;
}

export const appNavigation: AppNavItem[] = [
  { href: "/app", label: "Overview", icon: "overview", available: true },
  { href: "/app/compliance", label: "Compliance Center", icon: "compliance", permission: "tasks:read", available: false },
  { href: "/app/drivers", label: "Drivers", icon: "drivers", permission: "drivers:read", available: false },
  { href: "/app/vehicles", label: "Vehicles", icon: "vehicles", permission: "vehicles:read", available: false },
  { href: "/app/documents", label: "Documents", icon: "documents", permission: "documents:read", available: false },
  { href: "/app/calendar", label: "Calendar", icon: "calendar", permission: "tasks:read", available: false },
  { href: "/app/dot-monitoring", label: "DOT Monitoring", icon: "monitoring", permission: "org:read", available: false },
  { href: "/app/audit-center", label: "Safety Audit Center", icon: "audit", permission: "tasks:read", available: false },
  { href: "/app/academy", label: "Training Academy", icon: "academy", permission: "training:access", available: false },
  { href: "/app/services", label: "Services Marketplace", icon: "services", permission: "services:purchase", available: false },
  { href: "/app/partners", label: "Partner Offers", icon: "partners", available: false },
  { href: "/app/messages", label: "Messages", icon: "messages", available: false },
  { href: "/app/billing", label: "Billing", icon: "billing", permission: "billing:read", available: false },
  { href: "/app/settings", label: "Settings", icon: "settings", available: true },
  { href: "/app/help", label: "Help & Support", icon: "help", permission: "support:use", available: false },
];
