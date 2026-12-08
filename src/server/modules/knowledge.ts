import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertStaffPermission, type StaffContext } from "@/server/auth/session";
import { NotFoundError } from "@/server/modules/scope";

export class KnowledgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KnowledgeError";
  }
}

/** Public = published, and regulatory articles only once a named reviewer has verified them. */
const PUBLIC: Prisma.KnowledgeArticleWhereInput = { status: "PUBLISHED", OR: [{ kind: "PRODUCT" }, { kind: "REGULATORY", verifiedAt: { not: null } }] };
const PUBLIC_SQL = Prisma.sql`status = 'PUBLISHED' AND (kind = 'PRODUCT' OR (kind = 'REGULATORY' AND verified_at IS NOT NULL))`;

export const sourcesSchema = z.array(z.object({ title: z.string().min(1).max(200), url: z.string().url().max(500) })).max(10);

/** Lowercase search terms (letters/digits), stop words dropped by Postgres. Max 12 terms. */
export function searchTerms(q: string) {
  return [...new Set(q.toLowerCase().match(/[a-z0-9]{2,30}/g) ?? [])].slice(0, 12);
}

export async function searchArticles(q: string, limit = 8) {
  const terms = searchTerms(q);
  if (!terms.length) return [];
  const tsq = terms.join(" | ");
  const rows = await db.$queryRaw<{ id: string; rank: number }[]>`
    SELECT id, ts_rank(to_tsvector('english', title || ' ' || summary || ' ' || body), to_tsquery('english', ${tsq})) AS rank
    FROM knowledge_articles
    WHERE ${PUBLIC_SQL} AND to_tsvector('english', title || ' ' || summary || ' ' || body) @@ to_tsquery('english', ${tsq})
    ORDER BY rank DESC LIMIT ${limit}`;
  if (!rows.length) return [];
  const arts = await db.knowledgeArticle.findMany({ where: { id: { in: rows.map((r) => r.id) } } });
  return rows.map((r) => arts.find((a) => a.id === r.id)!).filter(Boolean);
}

export async function listPublicArticles() {
  const arts = await db.knowledgeArticle.findMany({ where: PUBLIC, select: { slug: true, title: true, summary: true, category: true, kind: true }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { title: "asc" }] });
  const groups = new Map<string, typeof arts>();
  for (const a of arts) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
  return [...groups.entries()].map(([category, articles]) => ({ category, articles }));
}

export async function getPublicArticle(slug: string) {
  const a = await db.knowledgeArticle.findFirst({ where: { ...PUBLIC, slug } });
  if (!a) throw new NotFoundError("Article");
  await db.knowledgeArticle.update({ where: { id: a.id }, data: { views: { increment: 1 } } }).catch(() => undefined);
  return { ...a, sources: sourcesSchema.catch([]).parse(a.sources) };
}

export async function recordHelpful(slug: string, helpful: boolean) {
  const a = await db.knowledgeArticle.findFirst({ where: { ...PUBLIC, slug }, select: { id: true } });
  if (!a) throw new NotFoundError("Article");
  await db.knowledgeArticle.update({ where: { id: a.id }, data: helpful ? { helpfulYes: { increment: 1 } } : { helpfulNo: { increment: 1 } } });
}

// ── Admin ──

export async function listArticlesForAdmin(staff: StaffContext) {
  assertStaffPermission(staff, "admin:content:manage");
  return db.knowledgeArticle.findMany({ orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { title: "asc" }] });
}

export const articleSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{3,80}$/, "Use lowercase letters, numbers and dashes"),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(300),
  body: z.string().trim().min(20).max(20000),
  category: z.string().trim().min(2).max(60),
  kind: z.enum(["PRODUCT", "REGULATORY"]),
  status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  sources: z.string().default("[]").transform((s, c) => {
    try {
      const r = sourcesSchema.safeParse(JSON.parse(s || "[]"));
      if (r.success) return r.data;
    } catch {}
    c.addIssue({ code: "custom", message: 'Sources must be JSON like [{"title":"eCFR 391.51","url":"https://www.ecfr.gov/..."}]' });
    return z.NEVER;
  }),
});

/** Editing a regulatory article's content clears its verification: it must be re-verified. */
export async function saveArticle(staff: StaffContext, id: string | null, input: z.input<typeof articleSchema>) {
  assertStaffPermission(staff, "admin:content:manage");
  const d = articleSchema.parse(input);
  if (d.kind === "REGULATORY" && !d.sources.length) throw new KnowledgeError("Regulatory articles need at least one official source.");
  const prev = id ? await db.knowledgeArticle.findUnique({ where: { id } }) : null;
  if (id && !prev) throw new NotFoundError("Article");
  const clash = await db.knowledgeArticle.findFirst({ where: { slug: d.slug, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new KnowledgeError("Another article already uses this slug.");
  const contentChanged = !prev || prev.body !== d.body || prev.title !== d.title || prev.summary !== d.summary || JSON.stringify(prev.sources) !== JSON.stringify(d.sources) || prev.kind !== d.kind;
  const clearVerification = d.kind === "REGULATORY" && contentChanged && !!prev?.verifiedAt;
  return db.$transaction(async (tx) => {
    const data = { ...d, sources: d.sources as Prisma.InputJsonValue, ...(clearVerification || d.kind === "PRODUCT" ? { verifiedAt: null, verifiedByName: null } : {}) };
    const a = id ? await tx.knowledgeArticle.update({ where: { id }, data }) : await tx.knowledgeArticle.create({ data });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: id ? "admin.knowledge.update" : "admin.knowledge.create", targetType: "knowledge_article", targetId: a.id, metadata: { status: d.status, kind: d.kind, verificationCleared: clearVerification } }, tx);
    return a;
  });
}

/** Records that a qualified person checked a regulatory article against its sources. */
export async function verifyArticle(staff: StaffContext, id: string, reviewer: string) {
  assertStaffPermission(staff, "admin:content:manage");
  const name = z.string().trim().min(3, "Enter the reviewer's name and credentials").max(160).parse(reviewer);
  const a = await db.knowledgeArticle.findUnique({ where: { id } });
  if (!a) throw new NotFoundError("Article");
  if (a.kind !== "REGULATORY") throw new KnowledgeError("Only regulatory articles need verification.");
  await db.$transaction(async (tx) => {
    await tx.knowledgeArticle.update({ where: { id }, data: { verifiedAt: new Date(), verifiedByName: name } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.knowledge.verify", targetType: "knowledge_article", targetId: id, metadata: { reviewer: name } }, tx);
  });
}
