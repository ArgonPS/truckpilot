import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertStaffPermission, type StaffContext } from "@/server/auth/session";
import { NotFoundError } from "@/server/modules/scope";
import { PARTNER_CATEGORIES } from "@/config/partners";

export class PartnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PartnerError";
  }
}

/** Visible = published, and partners that need a licensed referral (e.g. insurance) also need a recorded legal review. */
const VISIBLE: Prisma.AffiliatePartnerWhereInput = { status: "PUBLISHED", OR: [{ requiresLicensedReferral: false }, { legalReviewedAt: { not: null } }] };

export async function listVisiblePartners() {
  const partners = await db.affiliatePartner.findMany({
    where: VISIBLE,
    select: { id: true, slug: true, name: true, category: true, logoUrl: true, description: true, eligibility: true, offerSummary: true, disclosure: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const order = (c: string) => {
    const i = (PARTNER_CATEGORIES as readonly string[]).indexOf(c);
    return i === -1 ? 99 : i;
  };
  const groups = new Map<string, typeof partners>();
  for (const p of [...partners].sort((a, b) => order(a.category) - order(b.category))) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  return [...groups.entries()].map(([category, list]) => ({ category, partners: list }));
}

export function isSafeOutboundUrl(u: string) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Builds the partner URL with an opaque click token only: no customer data ever goes in the URL. */
export function buildOutboundUrl(p: { applicationUrl: string; trackingUrlTemplate: string | null }, clickToken: string) {
  const url = p.trackingUrlTemplate ? p.trackingUrlTemplate.replaceAll("{click_id}", encodeURIComponent(clickToken)) : p.applicationUrl;
  if (!isSafeOutboundUrl(url)) throw new PartnerError("Partner link is not configured.");
  return url;
}

export async function recordClick(slug: string, who: { organizationId: string | null; userId: string | null; sourcePage: string | null }) {
  const partner = await db.affiliatePartner.findFirst({ where: { ...VISIBLE, slug } });
  if (!partner) throw new NotFoundError("Partner");
  const clickToken = randomBytes(18).toString("base64url");
  const url = buildOutboundUrl(partner, clickToken);
  const sourcePage = who.sourcePage && /^\/[A-Za-z0-9/_-]{0,100}$/.test(who.sourcePage) ? who.sourcePage : null;
  await db.affiliateClick.create({ data: { partnerId: partner.id, clickToken, organizationId: who.organizationId, userId: who.userId, sourcePage } });
  return url;
}

export const hashSecret = (s: string) => createHash("sha256").update(s).digest("hex");

function secretMatches(given: string, hash: string | null) {
  if (!hash || !given) return false;
  const a = Buffer.from(hashSecret(given), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

const money = z.union([z.string(), z.number()]).optional().transform((v, c) => {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
    c.addIssue({ code: "custom", message: "Invalid amount" });
    return z.NEVER;
  }
  return Math.round(n * 100);
});

export const postbackSchema = z.object({
  partner: z.string().min(1).max(80),
  secret: z.string().min(1).max(200),
  ref: z.string().trim().min(1).max(120),
  click_id: z.string().max(64).optional(),
  status: z.enum(["referred", "confirmed", "rejected"]).default("confirmed"),
  commission: money,
  value: money,
});

/**
 * Server-to-server conversion postback. Authenticated per partner with a shared secret (stored hashed).
 * Idempotent by (partner, ref): repeats update the same conversion.
 */
export async function recordPostback(raw: Record<string, unknown>) {
  const input = postbackSchema.parse(raw);
  const partner = await db.affiliatePartner.findUnique({ where: { slug: input.partner } });
  if (!partner || !secretMatches(input.secret, partner.postbackSecretHash)) throw new PartnerError("unauthorized");
  const click = input.click_id ? await db.affiliateClick.findFirst({ where: { clickToken: input.click_id, partnerId: partner.id }, select: { organizationId: true, clickToken: true } }) : null;
  const status = input.status.toUpperCase() as "REFERRED" | "CONFIRMED" | "REJECTED";
  const data = { status, commissionCents: input.commission, valueCents: input.value, ...(click ? { clickToken: click.clickToken, organizationId: click.organizationId } : {}) };
  const conv = await db.affiliateConversion.upsert({
    where: { partnerId_externalReference: { partnerId: partner.id, externalReference: input.ref } },
    update: data,
    create: { partnerId: partner.id, externalReference: input.ref, source: "postback", ...data },
  });
  await writeAuditLog({ action: "affiliate.conversion.postback", targetType: "affiliate_conversion", targetId: conv.id, metadata: { partner: partner.slug, status, attributed: !!click } });
  return conv;
}

// ── Admin ──

export async function listPartnersForAdmin(staff: StaffContext) {
  assertStaffPermission(staff, "admin:partners:manage");
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [partners, clicks, conv] = await Promise.all([
    db.affiliatePartner.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.affiliateClick.groupBy({ by: ["partnerId"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    db.affiliateConversion.groupBy({ by: ["partnerId"], where: { createdAt: { gte: since }, status: "CONFIRMED" }, _count: { _all: true }, _sum: { commissionCents: true } }),
  ]);
  return partners.map((p) => ({
    ...p,
    clicks30: clicks.find((c) => c.partnerId === p.id)?._count._all ?? 0,
    conversions30: conv.find((c) => c.partnerId === p.id)?._count._all ?? 0,
    commission30: conv.find((c) => c.partnerId === p.id)?._sum.commissionCents ?? 0,
  }));
}

const optUrl = z.string().trim().max(500).optional().transform((v) => v || null);

export const partnerSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{3,60}$/, "Use lowercase letters, numbers and dashes"),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(1000),
  eligibility: z.string().trim().max(500).optional().transform((v) => v || null),
  offerSummary: z.string().trim().max(200).optional().transform((v) => v || null),
  commissionNote: z.string().trim().max(300).optional().transform((v) => v || null),
  applicationUrl: z.string().trim().url().max(500),
  trackingUrlTemplate: optUrl,
  logoUrl: optUrl,
  disclosure: z.string().trim().min(20).max(500),
  requiresLicensedReferral: z.union([z.literal("on"), z.literal("true"), z.literal(""), z.boolean()]).optional().transform((v) => v === "on" || v === "true" || v === true),
  status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

function checkPublishable(d: z.infer<typeof partnerSchema>, legalReviewedAt: Date | null) {
  if (d.status !== "PUBLISHED") return;
  for (const u of [d.applicationUrl, d.trackingUrlTemplate, d.logoUrl].filter(Boolean) as string[]) {
    if (!isSafeOutboundUrl(u.replaceAll("{click_id}", "x"))) throw new PartnerError("Partner links must use https.");
    if (/(^|\.)example\.(com|org|net)$/i.test(new URL(u.replaceAll("{click_id}", "x")).hostname)) throw new PartnerError("Replace the placeholder link with the partner's real link before publishing.");
  }
  if (d.trackingUrlTemplate && !d.trackingUrlTemplate.includes("{click_id}")) throw new PartnerError("The tracking link needs a {click_id} placeholder.");
  if (d.requiresLicensedReferral && !legalReviewedAt) throw new PartnerError("Record a legal review before publishing a partner that needs a licensed referral.");
}

export async function savePartner(staff: StaffContext, id: string | null, input: z.input<typeof partnerSchema>) {
  assertStaffPermission(staff, "admin:partners:manage");
  const data = partnerSchema.parse(input);
  const existing = id ? await db.affiliatePartner.findUnique({ where: { id } }) : null;
  if (id && !existing) throw new NotFoundError("Partner");
  checkPublishable(data, existing?.legalReviewedAt ?? null);
  const clash = await db.affiliatePartner.findFirst({ where: { slug: data.slug, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new PartnerError("Another partner already uses this slug.");
  return db.$transaction(async (tx) => {
    const p = id ? await tx.affiliatePartner.update({ where: { id }, data }) : await tx.affiliatePartner.create({ data });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: id ? "admin.partner.update" : "admin.partner.create", targetType: "affiliate_partner", targetId: p.id, metadata: { status: data.status } }, tx);
    return p;
  });
}

export async function recordLegalReview(staff: StaffContext, id: string, reviewer: string) {
  assertStaffPermission(staff, "admin:partners:manage");
  const name = z.string().trim().min(3, "Enter the reviewer's name").max(120).parse(reviewer);
  await db.$transaction(async (tx) => {
    await tx.affiliatePartner.update({ where: { id }, data: { legalReviewedAt: new Date(), legalReviewedBy: name } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.partner.legal_review", targetType: "affiliate_partner", targetId: id, metadata: { reviewer: name } }, tx);
  });
}

/** Returns a new postback secret once; only its hash is stored. */
export async function rotatePostbackSecret(staff: StaffContext, id: string) {
  assertStaffPermission(staff, "admin:partners:manage");
  const secret = randomBytes(24).toString("base64url");
  await db.$transaction(async (tx) => {
    await tx.affiliatePartner.update({ where: { id }, data: { postbackSecretHash: hashSecret(secret) } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.partner.rotate_secret", targetType: "affiliate_partner", targetId: id }, tx);
  });
  return secret;
}

export async function listConversions(staff: StaffContext, partnerId?: string) {
  assertStaffPermission(staff, "admin:partners:manage");
  return db.affiliateConversion.findMany({ where: partnerId ? { partnerId } : {}, include: { partner: { select: { name: true } }, organization: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
}

export const manualConversionSchema = z.object({
  partnerId: z.string().uuid(),
  externalReference: z.string().trim().min(1).max(120),
  status: z.enum(["REFERRED", "CONFIRMED", "REJECTED"]),
  commission: money,
  payoutStatus: z.enum(["UNPAID", "PENDING", "PAID", "VOID"]),
});

/** For partners that report by statement instead of postback. */
export async function saveManualConversion(staff: StaffContext, input: z.input<typeof manualConversionSchema>) {
  assertStaffPermission(staff, "admin:partners:manage");
  const d = manualConversionSchema.parse(input);
  return db.$transaction(async (tx) => {
    const c = await tx.affiliateConversion.upsert({
      where: { partnerId_externalReference: { partnerId: d.partnerId, externalReference: d.externalReference } },
      update: { status: d.status, commissionCents: d.commission, payoutStatus: d.payoutStatus },
      create: { partnerId: d.partnerId, externalReference: d.externalReference, status: d.status, commissionCents: d.commission, payoutStatus: d.payoutStatus, source: "manual" },
    });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.partner.conversion", targetType: "affiliate_conversion", targetId: c.id, metadata: { status: d.status, payoutStatus: d.payoutStatus } }, tx);
    return c;
  });
}
