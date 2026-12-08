import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import {
  type OrgPermission,
  type PlatformPermission,
  type OrgRoleKey,
  PLATFORM_ROLE_TO_KEY,
  resolveOrgPermissions,
} from "@/server/auth/permissions";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  platformRole: "NONE" | "SUPPORT_AGENT" | "COMPLIANCE_SPECIALIST" | "SUPER_ADMIN";
  twoFactorEnabled: boolean;
  sessionId: string;
  activeOrganizationId: string | null;
}

export interface TenantContext {
  userId: string;
  organizationId: string;
  organizationName: string;
  memberId: string;
  roleKey: OrgRoleKey;
  permissions: ReadonlySet<OrgPermission>;
  /** Empty = all records in the organization. */
  scopedDriverIds: readonly string[];
  scopedVehicleIds: readonly string[];
  driverId: string | null;
}

export interface StaffContext {
  userId: string;
  name: string;
  platformRole: CurrentUser["platformRole"];
  permissions: ReadonlySet<PlatformPermission>;
}

export class AuthorizationError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** Reads and validates the session once per request. Returns null when signed out. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, emailVerified: true, platformRole: true, status: true, twoFactorEnabled: true },
  });
  if (!user || user.status !== "ACTIVE") return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    platformRole: user.platformRole,
    twoFactorEnabled: user.twoFactorEnabled,
    sessionId: session.session.id,
    activeOrganizationId: (session.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.emailVerified) redirect("/verify-email");
  return user;
}

/** Loads the membership + effective permissions for a user in an organization. Pure DB, testable. */
export async function loadTenantContext(userId: string, preferredOrgId: string | null): Promise<TenantContext | null> {
  const memberships = await db.organizationMember.findMany({
    where: {
      userId,
      status: "ACTIVE",
      organization: { deletedAt: null, status: { not: "SUSPENDED" } },
    },
    include: {
      organization: { select: { id: true, name: true } },
      role: { include: { permissions: { include: { permission: { select: { key: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  const m = memberships.find((x) => x.organizationId === preferredOrgId) ?? memberships[0];
  if (!m) return null;
  return {
    userId,
    organizationId: m.organizationId,
    organizationName: m.organization.name,
    memberId: m.id,
    roleKey: m.role.key as OrgRoleKey,
    permissions: resolveOrgPermissions(
      m.role.permissions.map((rp) => rp.permission.key),
      m.extraPermissions,
    ),
    scopedDriverIds: m.scopedDriverIds,
    scopedVehicleIds: m.scopedVehicleIds,
    driverId: m.driverId,
  };
}

export const getTenantContext = cache(async (): Promise<TenantContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  return loadTenantContext(user.id, user.activeOrganizationId);
});

/** For customer-app pages and actions. Redirects to onboarding if the user has no organization. */
export async function requireOrgContext(permission?: OrgPermission): Promise<TenantContext> {
  await requireUser();
  const ctx = await getTenantContext();
  if (!ctx) redirect("/onboarding/organization");
  if (permission && !ctx.permissions.has(permission)) forbidden();
  return ctx;
}

/** Throws (instead of redirecting) for use inside server actions and route handlers. */
export function assertPermission(ctx: TenantContext, permission: OrgPermission) {
  if (!ctx.permissions.has(permission)) throw new AuthorizationError();
}

export async function loadStaffPermissions(platformRole: CurrentUser["platformRole"]): Promise<Set<PlatformPermission>> {
  if (platformRole === "NONE") return new Set();
  const role = await db.role.findUnique({
    where: { key: PLATFORM_ROLE_TO_KEY[platformRole] },
    include: { permissions: { include: { permission: { select: { key: true } } } } },
  });
  return new Set((role?.permissions ?? []).map((rp) => rp.permission.key as PlatformPermission));
}

export const getStaffContext = cache(async (): Promise<StaffContext | null> => {
  const user = await getCurrentUser();
  if (!user || user.platformRole === "NONE") return null;
  return {
    userId: user.id,
    name: user.name,
    platformRole: user.platformRole,
    permissions: await loadStaffPermissions(user.platformRole),
  };
});

/**
 * Staff console guard. Super administrators must have MFA enabled; until they do, they are sent to
 * security settings to enroll.
 */
export async function requireStaff(permission: PlatformPermission = "admin:access"): Promise<StaffContext> {
  const user = await requireUser();
  const staff = await getStaffContext();
  if (!staff) forbidden();
  if (user.platformRole === "SUPER_ADMIN" && !user.twoFactorEnabled && process.env.ADMIN_MFA_OPTIONAL !== "true") {
    redirect("/app/settings/security?mfa=required");
  }
  if (!staff.permissions.has(permission)) forbidden();
  return staff;
}

export async function getRequestMeta() {
  const h = await headers();
  return {
    ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null,
    userAgent: h.get("user-agent"),
  };
}

/** Throws (rather than rendering 403) when a staff context lacks a permission. For domain services. */
export function assertStaffPermission(staff: StaffContext, permission: PlatformPermission) {
  if (!staff.permissions.has(permission)) throw new AuthorizationError();
}
