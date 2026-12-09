import "server-only";
import { db } from "@/server/db/client";
import { advertisedFeatures } from "@/config/features";
import { formatCents } from "@/lib/format";

/** Public, read-only business configuration used by the marketing site and app. */

type PlanForList = {
  includedVehicles: number; includedDrivers: number; extraVehicleCents: number; extraDriverCents: number;
  maxVehicles: number | null; maxDrivers: number | null; entitlements: { key: string; enabled: boolean }[];
};

/**
 * What a plan advertises, generated from its limits and enabled entitlements. Only features in the
 * code catalogue (built features) appear, so pricing pages can't promise something that doesn't exist.
 */
export function planFeatureList(plan: PlanForList): string[] {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const fleet = [`Includes ${n(plan.includedVehicles, "vehicle")} and ${n(plan.includedDrivers, "driver")}`];
  const extras: string[] = [];
  if (plan.extraVehicleCents > 0) extras.push(`extra vehicles ${formatCents(plan.extraVehicleCents)}/mo each`);
  if (plan.extraDriverCents > 0) extras.push(`extra drivers ${formatCents(plan.extraDriverCents)}/mo each`);
  if (extras.length) fleet.push(extras.join(", ").replace(/^./, (c) => c.toUpperCase()));
  const caps: string[] = [];
  if (plan.maxVehicles !== null) caps.push(n(plan.maxVehicles, "vehicle"));
  if (plan.maxDrivers !== null) caps.push(n(plan.maxDrivers, "driver"));
  if (caps.length) fleet.push(`Up to ${caps.join(" and ")}`);
  if (!extras.length && caps.length) fleet.push("Larger fleets can join the waitlist. Extra trucks and drivers are not billed.");
  return [...fleet, ...advertisedFeatures(plan.entitlements.filter((e) => e.enabled).map((e) => e.key)).map((f) => f.label)];
}

export async function listVisiblePlans() {
  const plans = await db.subscriptionPlan.findMany({
    where: { isVisible: true },
    orderBy: { sortOrder: "asc" },
    include: { entitlements: true },
  });
  // featureBullets (free text) is no longer shown; the list is generated from real entitlements.
  return plans.map((p) => ({ ...p, featureBullets: planFeatureList(p) }));
}

export async function listPublicServices() {
  return db.service.findMany({
    where: { availability: { not: "DISABLED" } },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getPublicService(slug: string) {
  return db.service.findFirst({ where: { slug, availability: { not: "DISABLED" } } });
}

export async function listPublishedFaqs(topic?: string) {
  return db.faq.findMany({
    where: { status: "PUBLISHED", ...(topic ? { topic } : {}) },
    orderBy: [{ topic: "asc" }, { sortOrder: "asc" }],
  });
}

export async function listPublishedPosts() {
  return db.blogPost.findMany({
    where: { status: "PUBLISHED", publishedAt: { lte: new Date() } },
    orderBy: { publishedAt: "desc" },
    select: { slug: true, title: true, excerpt: true, publishedAt: true, authorName: true },
  });
}

export async function getPublishedPost(slug: string) {
  return db.blogPost.findFirst({ where: { slug, status: "PUBLISHED", publishedAt: { lte: new Date() } } });
}

export async function listPublishedPartners() {
  return db.affiliatePartner.findMany({ where: { status: "PUBLISHED" }, orderBy: { sortOrder: "asc" } });
}

export async function listActiveAnnouncements() {
  const now = new Date();
  return db.announcement.findMany({
    where: { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { startsAt: "desc" },
    take: 3,
  });
}
