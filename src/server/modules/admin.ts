import { FEATURE_BY_KEY } from "@/config/features";
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import type { StaffContext } from "@/server/auth/session";
import { AuthorizationError } from "@/server/auth/session";
import type { PlatformPermission } from "@/server/auth/permissions";

function assertStaff(staff: StaffContext, permission: PlatformPermission) {
  if (!staff.permissions.has(permission)) throw new AuthorizationError();
}

type Meta = { ipAddress?: string | null; userAgent?: string | null };

// ── Analytics (foundation: real counts from the database) ───────────

export async function getAdminOverview(staff: StaffContext) {
  assertStaff(staff, "admin:analytics:read");
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [orgs, newOrgs30, activeSubs, canceled30, failedPayments30, refunds30, openTickets, plans] = await Promise.all([
    db.organization.count({ where: { deletedAt: null } }),
    db.organization.count({ where: { createdAt: { gte: since30 } } }),
    db.subscription.findMany({ where: { status: { in: ["ACTIVE", "PAST_DUE", "TRIALING"] } }, select: { unitPriceCents: true, interval: true, planId: true, extraDrivers: true, extraVehicles: true, plan: { select: { extraDriverCents: true, extraVehicleCents: true } } } }),
    db.subscription.count({ where: { canceledAt: { gte: since30 } } }),
    db.paymentTransaction.count({ where: { status: "FAILED", occurredAt: { gte: since30 } } }),
    db.refund.aggregate({ where: { createdAt: { gte: since30 }, status: "SUCCEEDED" }, _sum: { amountCents: true } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "PENDING_STAFF", "ESCALATED"] } } }),
    db.subscriptionPlan.findMany({ select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const monthly = (s: (typeof activeSubs)[number]) => {
    const base = s.interval === "YEAR" ? s.unitPriceCents / 12 : s.interval === "WEEK" ? (s.unitPriceCents * 52) / 12 : s.unitPriceCents;
    return Math.round(base + s.extraDrivers * s.plan.extraDriverCents + s.extraVehicles * s.plan.extraVehicleCents);
  };
  const mrrCents = activeSubs.reduce((sum, s) => sum + monthly(s), 0);
  const byPlan = plans.map((p) => {
    const subs = activeSubs.filter((s) => s.planId === p.id);
    return { plan: p.name, subscribers: subs.length, mrrCents: subs.reduce((sum, s) => sum + monthly(s), 0) };
  });
  return {
    totalOrganizations: orgs,
    newOrganizations30d: newOrgs30,
    activeSubscribers: activeSubs.length,
    mrrCents,
    arrCents: mrrCents * 12,
    arpaCents: activeSubs.length ? Math.round(mrrCents / activeSubs.length) : 0,
    cancellations30d: canceled30,
    failedPayments30d: failedPayments30,
    refundedCents30d: refunds30._sum.amountCents ?? 0,
    openTickets,
    byPlan,
  };
}

// ── Customers ───────────────────────────────────────────────────────

export async function searchCustomers(staff: StaffContext, query: string | undefined, page = 1) {
  assertStaff(staff, "admin:customers:read");
  const q = query?.trim();
  const where: Prisma.OrganizationWhereInput = {
    deletedAt: null,
    ...(q
      ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { usdotNumber: { contains: q } }, { members: { some: { user: { email: { contains: q, mode: "insensitive" } } } } }] }
      : {}),
  };
  const take = 25;
  const [rows, total] = await Promise.all([
    db.organization.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * take,
      take,
      select: {
        id: true, name: true, usdotNumber: true, status: true, createdAt: true,
        subscriptions: { where: { status: { in: ["ACTIVE", "PAST_DUE", "TRIALING"] } }, select: { status: true, plan: { select: { name: true } } }, take: 1 },
        _count: { select: { drivers: true, vehicles: true, members: true } },
      },
    }),
    db.organization.count({ where }),
  ]);
  return { rows, total, page, pageCount: Math.max(1, Math.ceil(total / take)) };
}

export async function getCustomerDetail(staff: StaffContext, organizationId: string) {
  assertStaff(staff, "admin:customers:read");
  const org = await db.organization.findUnique({
    where: { id: organizationId },
    include: {
      carrierProfile: true,
      members: { include: { user: { select: { name: true, email: true } }, role: { select: { name: true } } } },
      subscriptions: { include: { plan: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      supportTickets: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, subject: true, status: true, createdAt: true } },
      _count: { select: { drivers: true, vehicles: true, documents: true, complianceTasks: true } },
    },
  });
  if (org) {
    // Viewing a customer record is itself an audited event.
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, organizationId, action: "admin.customer.view", targetType: "organization", targetId: organizationId });
  }
  return org;
}

export const suspendSchema = z.object({ organizationId: z.string().uuid(), reason: z.string().trim().min(5).max(500) });

export async function setCustomerSuspended(staff: StaffContext, input: { organizationId: string; reason?: string }, suspend: boolean, meta: Meta = {}) {
  assertStaff(staff, "admin:customers:manage");
  const organizationId = z.string().uuid().parse(input.organizationId);
  const reason = suspend ? suspendSchema.parse(input).reason : null;
  await db.$transaction(async (tx) => {
    await tx.organization.update({
      where: { id: organizationId },
      data: suspend ? { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: reason } : { status: "ACTIVE", suspendedAt: null, suspendedReason: null },
    });
    await writeAuditLog(
      { actorId: staff.userId, actorRole: staff.platformRole, organizationId, action: suspend ? "admin.customer.suspend" : "admin.customer.reinstate", targetType: "organization", targetId: organizationId, metadata: reason ? { reason } : undefined, ...meta },
      tx,
    );
  });
}

// ── Plans ───────────────────────────────────────────────────────────

const cents = z.coerce.number().int().min(0).max(10_000_000);
export const planUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(60),
  tagline: z.string().trim().max(160).optional(),
  monthlyPriceCents: cents,
  annualPriceCents: cents.nullable().optional(),
  weeklyPriceCents: cents.nullable().optional(),
  includedVehicles: z.coerce.number().int().min(0).max(1000),
  includedDrivers: z.coerce.number().int().min(0).max(1000),
  extraVehicleCents: cents,
  extraDriverCents: cents,
  maxVehicles: z.coerce.number().int().min(1).max(100000).nullable().optional(),
  maxDrivers: z.coerce.number().int().min(1).max(100000).nullable().optional(),
  features: z.array(z.string()).max(50).refine((keys) => keys.every((k) => FEATURE_BY_KEY.has(k)), "Unknown feature"),
  isPurchasable: z.boolean(),
  isVisible: z.boolean(),
  highlight: z.boolean(),
  stripeMonthlyPriceId: z.string().trim().regex(/^price_[A-Za-z0-9]+$/, "Stripe price IDs start with price_").nullable().optional(),
  stripeAnnualPriceId: z.string().trim().regex(/^price_[A-Za-z0-9]+$/, "Stripe price IDs start with price_").nullable().optional(),
  stripeExtraVehiclePriceId: z.string().trim().regex(/^price_[A-Za-z0-9]+$/, "Stripe price IDs start with price_").nullable().optional(),
  stripeExtraDriverPriceId: z.string().trim().regex(/^price_[A-Za-z0-9]+$/, "Stripe price IDs start with price_").nullable().optional(),
});
export type PlanUpdateInput = z.infer<typeof planUpdateSchema>;

export async function listPlansForAdmin(staff: StaffContext) {
  assertStaff(staff, "admin:plans:manage");
  return db.subscriptionPlan.findMany({ orderBy: { sortOrder: "asc" }, include: { entitlements: true, _count: { select: { subscriptions: true } } } });
}

export async function updatePlan(staff: StaffContext, input: PlanUpdateInput, meta: Meta = {}) {
  assertStaff(staff, "admin:plans:manage");
  const { id, features, ...data } = planUpdateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.subscriptionPlan.findUniqueOrThrow({ where: { id }, include: { entitlements: true } });
    const after = await tx.subscriptionPlan.update({ where: { id }, data });
    const beforeFeatures = before.entitlements.filter((e) => e.enabled && FEATURE_BY_KEY.has(e.key)).map((e) => e.key).sort();
    await setPlanFeatures(tx, id, features);
    const changed = Object.keys(data).filter((k) => JSON.stringify(before[k as keyof typeof before]) !== JSON.stringify(after[k as keyof typeof after]));
    if (JSON.stringify(beforeFeatures) !== JSON.stringify([...features].sort())) changed.push("features");
    await writeAuditLog(
      {
        actorId: staff.userId, actorRole: staff.platformRole, action: "admin.plan.update", targetType: "subscription_plan", targetId: id,
        metadata: { changed, before: Object.fromEntries(changed.map((k) => [k, before[k as keyof typeof before]])) as Prisma.InputJsonValue },
        ...meta,
      },
      tx,
    );
    return after;
  });
}

/** Catalogue features are exactly the selected ones; other entitlement keys (limits) are left alone. */
async function setPlanFeatures(tx: Prisma.TransactionClient, planId: string, features: string[]) {
  const catalogKeys = [...FEATURE_BY_KEY.keys()];
  await tx.planEntitlement.deleteMany({ where: { planId, key: { in: catalogKeys.filter((k) => !features.includes(k)) } } });
  for (const key of features) {
    await tx.planEntitlement.upsert({ where: { planId_key: { planId, key } }, update: { enabled: true }, create: { planId, key } });
  }
}

export const planCreateSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,30}$/, "Lowercase letters, digits and underscores"),
  name: z.string().trim().min(2).max(60),
  monthlyPriceCents: cents,
  includedVehicles: z.coerce.number().int().min(0).max(1000),
  includedDrivers: z.coerce.number().int().min(0).max(1000),
});

/** New tiers start hidden and not purchasable, so they can be configured before going live. */
export async function createPlan(staff: StaffContext, input: z.input<typeof planCreateSchema>, meta: Meta = {}) {
  assertStaff(staff, "admin:plans:manage");
  const data = planCreateSchema.parse(input);
  return db.$transaction(async (tx) => {
    if (await tx.subscriptionPlan.findUnique({ where: { key: data.key } })) throw new Error("A plan with that key already exists.");
    const max = await tx.subscriptionPlan.aggregate({ _max: { sortOrder: true } });
    const plan = await tx.subscriptionPlan.create({ data: { ...data, isPurchasable: false, isVisible: false, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    await setPlanFeatures(tx, plan.id, ["feature.dashboard"]);
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.plan.create", targetType: "subscription_plan", targetId: plan.id, metadata: { key: data.key, monthlyPriceCents: data.monthlyPriceCents }, ...meta }, tx);
    return plan;
  });
}

// ── Services ────────────────────────────────────────────────────────

export const serviceUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(100),
  summary: z.string().trim().min(10).max(300),
  priceCents: cents,
  governmentFeeNote: z.string().trim().max(500).optional(),
  freeOfficialAlternative: z.string().trim().max(500).optional(),
  processingEstimate: z.string().trim().max(120).optional(),
  refundTerms: z.string().trim().min(10).max(1000),
  availability: z.enum(["AVAILABLE", "COMING_SOON", "DISABLED"]),
});
export type ServiceUpdateInput = z.infer<typeof serviceUpdateSchema>;

export async function listServicesForAdmin(staff: StaffContext) {
  assertStaff(staff, "admin:services:manage");
  return db.service.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { orders: true } } } });
}

export async function updateService(staff: StaffContext, input: ServiceUpdateInput, meta: Meta = {}) {
  assertStaff(staff, "admin:services:manage");
  const { id, ...data } = serviceUpdateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.service.findUniqueOrThrow({ where: { id } });
    if (data.availability === "AVAILABLE" && before.isRegulated && !before.providerName) {
      throw new Error("Regulated services need an authorized provider assigned before they can be made available.");
    }
    const after = await tx.service.update({ where: { id }, data });
    await writeAuditLog(
      { actorId: staff.userId, actorRole: staff.platformRole, action: "admin.service.update", targetType: "service", targetId: id, metadata: { before: { priceCents: before.priceCents, availability: before.availability }, after: { priceCents: after.priceCents, availability: after.availability } }, ...meta },
      tx,
    );
    return after;
  });
}

// ── Rules & audit log (read) ───────────────────────────────────────

export async function listRulesForAdmin(staff: StaffContext) {
  assertStaff(staff, "admin:rules:read");
  return db.complianceRule.findMany({
    orderBy: { key: "asc" },
    include: { category: { select: { name: true } }, currentVersion: true, _count: { select: { versions: true, tasks: true } } },
  });
}

export async function listAuditLog(staff: StaffContext, opts: { action?: string; page?: number } = {}) {
  assertStaff(staff, "admin:audit:read");
  const take = 50;
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.AuditLogWhereInput = opts.action ? { action: { startsWith: opts.action } } : {};
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * take, take,
      include: { actor: { select: { name: true, email: true } }, organization: { select: { name: true } } },
    }),
    db.auditLog.count({ where }),
  ]);
  return { rows, total, page, pageCount: Math.max(1, Math.ceil(total / take)) };
}
