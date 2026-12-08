/**
 * Canonical permission catalogue and default role grants.
 *
 * The database (`roles`, `permissions`, `role_permissions`) is the runtime source of truth and
 * is seeded from this file. Code checks permission keys, never role names.
 */

export const ORG_PERMISSIONS = {
  "org:read": "View organization profile",
  "org:update": "Edit organization profile",
  "members:read": "View team members",
  "members:manage": "Invite, change roles and revoke team members",
  "billing:read": "View billing, invoices and subscription",
  "billing:manage": "Change plan, payment method, cancel subscription",
  "drivers:read": "View drivers",
  "drivers:write": "Create and edit drivers",
  "vehicles:read": "View vehicles",
  "vehicles:write": "Create and edit vehicles",
  "documents:read": "View and download documents",
  "documents:write": "Upload and edit documents",
  "tasks:read": "View compliance tasks",
  "tasks:write": "Update compliance tasks",
  "reports:generate": "Generate compliance reports",
  "services:purchase": "Purchase marketplace services",
  "training:access": "Access the training academy",
  "training:assign": "Assign courses and view the team's training progress",
  "audit:prepare": "Build audit preparation checklists and download audit packages",
  "org:delete": "Export all company data and request deletion of the organization",
  "support:use": "Create and reply to support tickets",
  "self:update": "Update own permitted personal information",
} as const;

export const PLATFORM_PERMISSIONS = {
  "admin:access": "Access the staff console",
  "admin:customers:read": "View customer organizations (limited fields)",
  "admin:customers:manage": "Suspend or reinstate customers",
  "admin:billing:read": "View subscriptions and payments",
  "admin:billing:refund": "Issue refunds through the payment provider",
  "admin:plans:manage": "Configure plans, pricing, entitlements and promotions",
  "admin:services:manage": "Configure the (dormant) services catalogue",
  "admin:rules:read": "View compliance rules",
  "admin:rules:manage": "Create and version compliance rules",
  "admin:rules:approve": "Record professional approval and activate or deactivate compliance rules",
  "admin:content:manage": "Manage courses, knowledge base, templates, FAQs, announcements and email templates",
  "admin:partners:manage": "Manage affiliate partners",
  "admin:support:manage": "Manage support tickets",
  "admin:staff:manage": "Manage staff accounts and permissions",
  "admin:audit:read": "Read the audit log",
  "admin:analytics:read": "View business analytics",
  "admin:settings:manage": "Change system settings and integrations",
} as const;

export type OrgPermission = keyof typeof ORG_PERMISSIONS;
export type PlatformPermission = keyof typeof PLATFORM_PERMISSIONS;
export type Permission = OrgPermission | PlatformPermission;

const ALL_ORG = Object.keys(ORG_PERMISSIONS) as OrgPermission[];
const ALL_PLATFORM = Object.keys(PLATFORM_PERMISSIONS) as PlatformPermission[];

export const ORG_ROLE_KEYS = ["org.owner", "org.fleet_manager", "org.driver"] as const;
export type OrgRoleKey = (typeof ORG_ROLE_KEYS)[number];

export const PLATFORM_ROLE_KEYS = [
  "platform.support_agent",
  "platform.compliance_specialist",
  "platform.super_admin",
] as const;
export type PlatformRoleKey = (typeof PLATFORM_ROLE_KEYS)[number];

export const DEFAULT_ROLE_GRANTS: Record<
  OrgRoleKey | PlatformRoleKey,
  { name: string; description: string; permissions: Permission[] }
> = {
  "org.owner": {
    name: "Owner",
    description: "Company owner with full access to the organization, including billing.",
    permissions: ALL_ORG,
  },
  "org.fleet_manager": {
    name: "Fleet manager",
    description: "Manages assigned drivers and vehicles. No billing access unless granted.",
    permissions: [
      "org:read",
      "members:read",
      "drivers:read",
      "drivers:write",
      "vehicles:read",
      "vehicles:write",
      "documents:read",
      "documents:write",
      "tasks:read",
      "tasks:write",
      "reports:generate",
      "training:access",
      "training:assign",
      "audit:prepare",
      "support:use",
      "self:update",
    ],
  },
  "org.driver": {
    name: "Driver",
    description: "Accesses assigned training, own documents and own tasks.",
    permissions: ["training:access", "documents:write", "tasks:read", "self:update", "support:use"],
  },
  "platform.support_agent": {
    name: "Support agent",
    description: "Handles support tickets with limited customer information.",
    permissions: ["admin:access", "admin:customers:read", "admin:support:manage"],
  },
  // The COMPLIANCE_SPECIALIST platform role is kept for the database enum, but TruckPilot Pro is
  // self-service: this role reviews content (courses, articles, rule drafts) and never works customer files.
  "platform.compliance_specialist": {
    name: "Content reviewer",
    description: "Drafts and reviews academy courses, knowledge base articles and rule versions. No customer data.",
    permissions: ["admin:access", "admin:rules:read", "admin:content:manage"],
  },
  "platform.super_admin": {
    name: "Super administrator",
    description: "Full platform administration. Every sensitive action is audited; MFA required.",
    permissions: ALL_PLATFORM,
  },
};

export const PLATFORM_ROLE_TO_KEY = {
  SUPPORT_AGENT: "platform.support_agent",
  COMPLIANCE_SPECIALIST: "platform.compliance_specialist",
  SUPER_ADMIN: "platform.super_admin",
} as const satisfies Record<string, PlatformRoleKey>;

/** Effective org permissions = role grants ∪ explicit member grants (limited to org scope). */
export function resolveOrgPermissions(
  rolePermissions: readonly string[],
  extraPermissions: readonly string[],
): Set<OrgPermission> {
  const result = new Set<OrgPermission>();
  for (const p of [...rolePermissions, ...extraPermissions]) {
    if (p in ORG_PERMISSIONS) result.add(p as OrgPermission);
  }
  return result;
}

/** A role can never be granted platform permissions through org membership. */
export function isOrgPermission(p: string): p is OrgPermission {
  return p in ORG_PERMISSIONS;
}
