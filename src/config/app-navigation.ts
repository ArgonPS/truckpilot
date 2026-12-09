import type { OrgPermission } from "@/server/auth/permissions";

export type AppNavIcon =
  | "overview" | "compliance" | "drivers" | "vehicles" | "documents" | "calendar" | "monitoring" | "audit"
  | "academy" | "services" | "partners" | "messages" | "billing" | "settings" | "help" | "reports" | "templates";

export interface AppNavItem {
  href: string;
  label: string;
  icon: AppNavIcon;
  permission?: OrgPermission;
  /** Shown when the member has any of these (e.g. drivers can file their own documents). */
  anyPermission?: OrgPermission[];
  /** Modules not yet released render as disabled "Soon" items instead of placeholder pages. */
  available: boolean;
}

export function canSeeNavItem(item: AppNavItem, has: (p: OrgPermission) => boolean) {
  if (item.permission && !has(item.permission)) return false;
  if (item.anyPermission && !item.anyPermission.some(has)) return false;
  return true;
}

export const appNavigation: AppNavItem[] = [
  { href: "/app", label: "Overview", icon: "overview", available: true },
  { href: "/app/compliance", label: "Compliance Center", icon: "compliance", permission: "tasks:read", available: true },
  { href: "/app/drivers", label: "Drivers", icon: "drivers", permission: "drivers:read", available: true },
  { href: "/app/vehicles", label: "Vehicles", icon: "vehicles", permission: "vehicles:read", available: true },
  { href: "/app/documents", label: "Documents", icon: "documents", anyPermission: ["documents:read", "documents:write"], available: true },
  { href: "/app/safety", label: "Public records", icon: "monitoring", permission: "org:read", available: true },
  { href: "/app/clearinghouse", label: "Clearinghouse", icon: "monitoring", permission: "drivers:read", available: true },
  { href: "/app/hiring", label: "Hiring", icon: "drivers", permission: "drivers:read", available: true },
  { href: "/app/accidents", label: "Accidents", icon: "audit", permission: "org:read", available: true },
  { href: "/app/calendar", label: "Calendar", icon: "calendar", permission: "tasks:read", available: true },
  { href: "/app/audit-center", label: "Audit Preparation", icon: "audit", permission: "audit:prepare", available: true },
  { href: "/app/academy", label: "Training Academy", icon: "academy", permission: "training:access", available: true },
  { href: "/app/templates", label: "Templates", icon: "templates", permission: "documents:read", available: true },
  { href: "/app/partners", label: "Partner Offers", icon: "partners", permission: "org:read", available: true },
  { href: "/app/reports", label: "Reports", icon: "reports", permission: "reports:generate", available: true },
  { href: "/app/billing", label: "Billing", icon: "billing", permission: "billing:read", available: true },
  { href: "/app/settings", label: "Settings", icon: "settings", available: true },
  { href: "/app/help", label: "Help & Support", icon: "help", permission: "support:use", available: true },
];
