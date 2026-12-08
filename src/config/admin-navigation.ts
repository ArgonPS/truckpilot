import type { PlatformPermission } from "@/server/auth/permissions";

export const adminNavigation: { href: string; label: string; permission: PlatformPermission; available: boolean }[] = [
  { href: "/admin", label: "Overview", permission: "admin:access", available: true },
  { href: "/admin/customers", label: "Customers", permission: "admin:customers:read", available: true },
  { href: "/admin/plans", label: "Plans & pricing", permission: "admin:plans:manage", available: true },
  { href: "/admin/services", label: "Services", permission: "admin:services:manage", available: true },
  { href: "/admin/rules", label: "Compliance rules", permission: "admin:rules:read", available: true },
  { href: "/admin/audit-log", label: "Audit log", permission: "admin:audit:read", available: true },
  { href: "/admin/support", label: "Support", permission: "admin:support:manage", available: false },
  { href: "/admin/content", label: "Content", permission: "admin:content:manage", available: false },
  { href: "/admin/partners", label: "Partners", permission: "admin:partners:manage", available: false },
  { href: "/admin/staff", label: "Staff", permission: "admin:staff:manage", available: false },
];
