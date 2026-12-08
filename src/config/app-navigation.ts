import type { OrgPermission } from "@/server/auth/permissions";

export type AppNavIcon =
  | "overview" | "compliance" | "drivers" | "vehicles" | "documents" | "calendar" | "monitoring" | "audit"
  | "academy" | "services" | "partners" | "messages" | "billing" | "settings" | "help" | "reports";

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
  { href: "/app/calendar", label: "Calendar", icon: "calendar", permission: "tasks:read", available: true },
  { href: "/app/dot-monitoring", label: "DOT Monitoring", icon: "monitoring", permission: "org:read", available: false },
  { href: "/app/audit-center", label: "Safety Audit Center", icon: "audit", permission: "tasks:read", available: false },
  { href: "/app/academy", label: "Training Academy", icon: "academy", permission: "training:access", available: false },
  { href: "/app/services", label: "Services Marketplace", icon: "services", permission: "services:purchase", available: false },
  { href: "/app/partners", label: "Partner Offers", icon: "partners", available: false },
  { href: "/app/messages", label: "Messages", icon: "messages", available: false },
  { href: "/app/reports", label: "Reports", icon: "reports", permission: "reports:generate", available: true },
  { href: "/app/billing", label: "Billing", icon: "billing", permission: "billing:read", available: true },
  { href: "/app/settings", label: "Settings", icon: "settings", available: true },
  { href: "/app/help", label: "Help & Support", icon: "help", permission: "support:use", available: true },
];
