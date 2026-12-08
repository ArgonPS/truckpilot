import "server-only";
import { driverScope, subjectScope, vehicleScope } from "@/server/modules/scope";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { slugify } from "@/lib/format";
import { brand } from "@/config/brand";
import { getEmailProvider } from "@/server/providers/email";
import { assertPermission, AuthorizationError, type TenantContext } from "@/server/auth/session";
import { isOrgPermission, type OrgRoleKey } from "@/server/auth/permissions";

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter your company name").max(120),
  usdotNumber: z
    .string()
    .trim()
    .regex(/^\d{1,8}$/, "USDOT numbers are 1–8 digits")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  phone: z.string().trim().max(32).optional(),
  addressLine1: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use the 2-letter state code")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  postalCode: z.string().trim().max(10).optional(),
});
export type OrganizationProfileInput = z.infer<typeof organizationProfileSchema>;

async function uniqueSlug(name: string) {
  const base = slugify(name);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}-${randomBytes(2).toString("hex")}`;
    const exists = await db.organization.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  return `${base}-${randomBytes(6).toString("hex")}`;
}

/** Creates an organization with the user as owner. Used at registration and in-app onboarding. */
export async function createOrganizationForUser(userId: string, input: OrganizationProfileInput) {
  const data = organizationProfileSchema.parse(input);
  const ownerRole = await db.role.findUniqueOrThrow({ where: { key: "org.owner" } });
  const slug = await uniqueSlug(data.name);
  return db.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { ...data, slug, members: { create: { userId, roleId: ownerRole.id, status: "ACTIVE" } } },
    });
    await tx.session.updateMany({ where: { userId }, data: { activeOrganizationId: org.id } });
    await writeAuditLog({ actorId: userId, organizationId: org.id, action: "org.create", targetType: "organization", targetId: org.id }, tx);
    return org;
  });
}

export async function updateOrganizationProfile(ctx: TenantContext, input: OrganizationProfileInput) {
  assertPermission(ctx, "org:update");
  const data = organizationProfileSchema.parse(input);
  return db.$transaction(async (tx) => {
    const org = await tx.organization.update({ where: { id: ctx.organizationId }, data });
    await writeAuditLog(
      { actorId: ctx.userId, organizationId: ctx.organizationId, action: "org.update", targetType: "organization", targetId: org.id, metadata: { fields: Object.keys(data) } },
      tx,
    );
    return org;
  });
}

export async function getOrganizationOverview(ctx: TenantContext) {
  const orgId = ctx.organizationId;
  const today = new Date();
  const in30 = new Date(today.getTime() + 30 * 86_400_000);
  // Counts follow the member's scope: fleet managers see their assigned units, drivers only themselves.
  // A driver login not yet linked to a driver record sees nothing rather than an error.
  const none = { organizationId: orgId, id: "00000000-0000-0000-0000-000000000000" };
  const scoped = (perm: "tasks:read" | "documents:read") => (ctx.permissions.has(perm) || ctx.driverId ? subjectScope(ctx, perm) : none);
  const taskWhere = scoped("tasks:read");
  const docWhere = { ...scoped("documents:read"), deletedAt: null };
  const [org, activeDrivers, activeVehicles, tasks, upcoming, docsAttention, documents, activity, subscription, trainingDue] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: orgId }, include: { carrierProfile: true } }),
    ctx.permissions.has("drivers:read") ? db.driver.count({ where: { ...driverScope(ctx), status: "ACTIVE" } }) : Promise.resolve(0),
    ctx.permissions.has("vehicles:read") ? db.vehicle.count({ where: { ...vehicleScope(ctx), status: "ACTIVE" } }) : Promise.resolve(0),
    db.complianceTask.findMany({ where: taskWhere, select: { status: true } }),
    db.complianceTask.findMany({
      where: { AND: [taskWhere, { dueOn: { gte: today, lte: in30 }, status: { notIn: ["COMPLETED", "NOT_APPLICABLE"] } }] },
      orderBy: { dueOn: "asc" },
      take: 5,
      select: { id: true, title: true, dueOn: true, status: true },
    }),
    db.document.count({ where: { AND: [docWhere, { OR: [{ expiresOn: { lte: in30 } }, { status: { in: ["PENDING_SCAN", "QUARANTINED"] } }] }] } }),
    db.document.count({ where: docWhere }),
    ctx.permissions.has("org:read")
      ? db.auditLog.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { id: true, action: true, createdAt: true, actor: { select: { name: true } } },
        })
      : Promise.resolve([]),
    db.subscription.findFirst({
      where: { organizationId: orgId, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } },
      include: { plan: { select: { name: true, key: true } } },
    }),
    // Courses assigned to this user that they haven't completed yet.
    db.courseAssignment.count({
      where: { organizationId: orgId, userId: ctx.userId, course: { status: "PUBLISHED", progress: { none: { userId: ctx.userId, organizationId: orgId, completedAt: { not: null } } } } },
    }),
  ]);
  const overdue = tasks.filter((t) => t.status === "OVERDUE").length;
  return { org, activeDrivers, activeVehicles, taskStatuses: tasks.map((t) => t.status), upcoming, overdue, docsAttention, documents, activity, subscription, trainingDue };
}

// ── Team management ──────────────────────────────────────────────

const INVITABLE_ROLES = ["org.fleet_manager", "org.driver", "org.owner"] as const satisfies readonly OrgRoleKey[];

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  roleKey: z.enum(INVITABLE_ROLES),
  grantBilling: z.boolean().default(false),
});

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function inviteMember(ctx: TenantContext, input: z.input<typeof inviteMemberSchema>) {
  assertPermission(ctx, "members:manage");
  const data = inviteMemberSchema.parse(input);
  if (data.roleKey === "org.owner" && ctx.roleKey !== "org.owner") throw new AuthorizationError("Only owners can invite owners.");
  const role = await db.role.findUniqueOrThrow({ where: { key: data.roleKey } });
  const existingUser = await db.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (existingUser) {
    const existing = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: ctx.organizationId, userId: existingUser.id } },
    });
    if (existing && existing.status === "ACTIVE") throw new Error("That person is already a member of this organization.");
  }
  const token = randomBytes(32).toString("base64url");
  const extra = data.grantBilling && data.roleKey === "org.fleet_manager" ? ["billing:read"] : [];
  const member = await db.$transaction(async (tx) => {
    const m = await tx.organizationMember.create({
      data: {
        organizationId: ctx.organizationId,
        roleId: role.id,
        status: "INVITED",
        inviteEmail: data.email,
        inviteTokenHash: hashInviteToken(token),
        inviteExpiresAt: new Date(Date.now() + 7 * 86_400_000),
        invitedById: ctx.userId,
        extraPermissions: extra.filter(isOrgPermission),
      },
    });
    await writeAuditLog(
      { actorId: ctx.userId, organizationId: ctx.organizationId, action: "member.invite", targetType: "organization_member", targetId: m.id, metadata: { role: data.roleKey, extra } },
      tx,
    );
    return m;
  });
  await getEmailProvider().send({
    to: data.email,
    subject: `You've been invited to ${ctx.organizationName} on ${brand.name}`,
    text: `You have been invited to join ${ctx.organizationName} on ${brand.name} as ${role.name}.\n\nAccept the invitation (expires in 7 days):\n${brand.url}/invite/${token}`,
  });
  return member;
}

export async function acceptInvite(userId: string, userEmail: string, token: string) {
  const member = await db.organizationMember.findUnique({ where: { inviteTokenHash: hashInviteToken(token) } });
  if (!member || member.status !== "INVITED" || !member.inviteExpiresAt || member.inviteExpiresAt < new Date()) {
    throw new Error("This invitation is invalid or has expired.");
  }
  if (member.inviteEmail?.toLowerCase() !== userEmail.toLowerCase()) {
    throw new Error("This invitation was sent to a different email address.");
  }
  return db.$transaction(async (tx) => {
    const updated = await tx.organizationMember.update({
      where: { id: member.id },
      data: { userId, status: "ACTIVE", inviteTokenHash: null, inviteExpiresAt: null },
    });
    await tx.session.updateMany({ where: { userId }, data: { activeOrganizationId: member.organizationId } });
    await writeAuditLog({ actorId: userId, organizationId: member.organizationId, action: "member.accept_invite", targetType: "organization_member", targetId: member.id }, tx);
    return updated;
  });
}

export async function listMembers(ctx: TenantContext) {
  assertPermission(ctx, "members:read");
  return db.organizationMember.findMany({
    where: { organizationId: ctx.organizationId, status: { not: "REVOKED" } },
    include: { user: { select: { name: true, email: true } }, role: { select: { key: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Revokes access immediately: membership revoked and the member's sessions switched away. */
export async function revokeMember(ctx: TenantContext, memberId: string) {
  assertPermission(ctx, "members:manage");
  const member = await db.organizationMember.findFirst({
    where: { id: memberId, organizationId: ctx.organizationId },
    include: { role: true },
  });
  if (!member) throw new AuthorizationError("Member not found.");
  if (member.id === ctx.memberId) throw new Error("You cannot remove yourself.");
  if (member.role.key === "org.owner") {
    const owners = await db.organizationMember.count({ where: { organizationId: ctx.organizationId, status: "ACTIVE", role: { key: "org.owner" } } });
    if (owners <= 1) throw new Error("An organization must keep at least one owner.");
  }
  await db.$transaction(async (tx) => {
    await tx.organizationMember.update({ where: { id: member.id }, data: { status: "REVOKED", revokedAt: new Date(), inviteTokenHash: null } });
    if (member.userId) {
      await tx.session.updateMany({ where: { userId: member.userId, activeOrganizationId: ctx.organizationId }, data: { activeOrganizationId: null } });
    }
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "member.revoke", targetType: "organization_member", targetId: member.id }, tx);
  });
}
