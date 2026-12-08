import "server-only";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, assertStaffPermission, type StaffContext, type TenantContext } from "@/server/auth/session";
import { getEntitlements, EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { templateBodySchema } from "@/lib/templates/schema";
import { renderTemplatePdf } from "@/lib/templates/render-pdf";
import { brand } from "@/config/brand";

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

const FEATURE = "feature.templates";

async function assertTemplates(ctx: TenantContext) {
  assertPermission(ctx, "documents:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has(FEATURE)) throw new EntitlementError(FEATURE, "Templates aren't included in your plan.");
}

export async function listTemplates(ctx: TenantContext) {
  await assertTemplates(ctx);
  return db.documentTemplate.findMany({ where: { status: "PUBLISHED" }, select: { id: true, key: true, title: true, summary: true, description: true, category: true }, orderBy: [{ sortOrder: "asc" }, { title: "asc" }] });
}

/** Renders a published template to PDF. Works in read-only accounts (no customer data is involved). */
export async function downloadTemplate(ctx: TenantContext, key: string) {
  await assertTemplates(ctx);
  const t = await db.documentTemplate.findFirst({ where: { key, status: "PUBLISHED" } });
  if (!t) throw new NotFoundError("Template");
  const body = templateBodySchema.safeParse(t.body);
  if (!body.success) throw new TemplateError("This template can't be generated right now.");
  const bytes = await renderTemplatePdf({ title: t.title, body: body.data, brand: brand.name });
  await db.documentTemplate.update({ where: { id: t.id }, data: { downloads: { increment: 1 } } });
  return { bytes, fileName: `${t.key}.pdf` };
}

// ── Admin ──

export async function listTemplatesForAdmin(staff: StaffContext) {
  assertStaffPermission(staff, "admin:content:manage");
  return db.documentTemplate.findMany({ orderBy: [{ sortOrder: "asc" }, { title: "asc" }] });
}

const CATEGORIES = ["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "VEHICLE_REGISTRATION", "INSURANCE", "INSPECTION_REPORT", "MAINTENANCE_RECORD", "OPERATING_AUTHORITY", "TAX_REGISTRATION", "SAFETY_AUDIT", "TRAINING_CERTIFICATE", "GENERAL"] as const;

export const templateSchema = z.object({
  key: z.string().trim().regex(/^[a-z0-9-]{3,60}$/, "Use lowercase letters, numbers and dashes"),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().max(300).optional().transform((v) => v || null),
  description: z.string().trim().max(2000).optional().transform((v) => v || null),
  category: z.enum(CATEGORIES),
  status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  body: z.string().transform((s, c) => {
    try {
      const r = templateBodySchema.safeParse(JSON.parse(s));
      if (r.success) return r.data;
      c.addIssue({ code: "custom", message: `Template body: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}` });
    } catch {
      c.addIssue({ code: "custom", message: "Template body must be valid JSON" });
    }
    return z.NEVER;
  }),
});

export async function saveTemplate(staff: StaffContext, id: string | null, input: z.input<typeof templateSchema>) {
  assertStaffPermission(staff, "admin:content:manage");
  const data = templateSchema.parse(input);
  const clash = await db.documentTemplate.findFirst({ where: { key: data.key, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new TemplateError("Another template already uses this key.");
  return db.$transaction(async (tx) => {
    const t = id
      ? await tx.documentTemplate.update({ where: { id }, data })
      : await tx.documentTemplate.create({ data });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: id ? "admin.template.update" : "admin.template.create", targetType: "document_template", targetId: t.id, metadata: { status: data.status } }, tx);
    return t;
  });
}

export async function previewTemplatePdf(staff: StaffContext, id: string) {
  assertStaffPermission(staff, "admin:content:manage");
  const t = await db.documentTemplate.findUnique({ where: { id } });
  if (!t) throw new NotFoundError("Template");
  const body = templateBodySchema.parse(t.body);
  return { bytes: await renderTemplatePdf({ title: t.title, body, brand: brand.name }), fileName: `${t.key}-preview.pdf` };
}
