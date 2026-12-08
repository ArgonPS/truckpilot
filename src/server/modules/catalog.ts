import "server-only";
import { db } from "@/server/db/client";

/** Public, read-only business configuration used by the marketing site and app. */

export async function listVisiblePlans() {
  return db.subscriptionPlan.findMany({
    where: { isVisible: true },
    orderBy: { sortOrder: "asc" },
    include: { entitlements: true },
  });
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
