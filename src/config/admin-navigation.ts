import type { PlatformPermission } from "@/server/auth/permissions";

export const adminNavigation: { href: string; label: string; permission: PlatformPermission; available: boolean }[] = [
  { href: "/admin", label: "Overview", permission: "admin:access", available: true },
  { href: "/admin/funnel", label: "Funnel & attribution", permission: "admin:analytics:read", available: true },
  { href: "/admin/customers", label: "Customers", permission: "admin:customers:read", available: true },
  { href: "/admin/payments", label: "Payments", permission: "admin:billing:read", available: true },
  { href: "/admin/plans", label: "Plans & pricing", permission: "admin:plans:manage", available: true },
  { href: "/admin/rules", label: "Compliance rules", permission: "admin:rules:read", available: true },
  { href: "/admin/providers", label: "Carrier data", permission: "admin:analytics:read", available: true },
  { href: "/admin/email-templates", label: "Email templates", permission: "admin:content:manage", available: true },
  { href: "/admin/settings", label: "Settings", permission: "admin:settings:manage", available: true },
  { href: "/admin/operations", label: "Operations", permission: "admin:settings:manage", available: true },
  { href: "/admin/audit-log", label: "Audit log", permission: "admin:audit:read", available: true },
  { href: "/admin/support", label: "Support", permission: "admin:support:manage", available: true },
  { href: "/admin/academy", label: "Academy", permission: "admin:content:manage", available: true },
  { href: "/admin/knowledge", label: "Help center", permission: "admin:content:manage", available: true },
  { href: "/admin/templates", label: "Templates", permission: "admin:content:manage", available: true },
  { href: "/admin/partners", label: "Partners", permission: "admin:partners:manage", available: true },
  { href: "/admin/staff", label: "Staff", permission: "admin:staff:manage", available: false },
];
