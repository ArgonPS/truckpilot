import "server-only";
import { z } from "zod";
import type { Prisma, TicketStatus } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, assertStaffPermission, type StaffContext, type TenantContext } from "@/server/auth/session";
import { NotFoundError } from "@/server/modules/scope";
import { sendTemplatedEmail } from "@/server/notifications/email";
import { getEntitlements } from "@/server/modules/billing";
import { brand } from "@/config/brand";
import { logger } from "@/lib/logger";

export class SupportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupportError";
  }
}

export const TICKET_CATEGORIES = { account: "Account and login", billing: "Billing", documents: "Documents", tasks: "Tasks and reminders", fleet: "Drivers and vehicles", other: "Something else" } as const;

export const ticketSchema = z.object({
  subject: z.string().trim().min(4, "Add a short subject").max(160),
  category: z.enum(Object.keys(TICKET_CATEGORIES) as [keyof typeof TICKET_CATEGORIES]),
  body: z.string().trim().min(10, "Tell us a bit more (at least 10 characters)").max(5000),
});
export const ref = (n: number) => `TP-${String(n).padStart(5, "0")}`;

function customerScope(ctx: TenantContext): Prisma.SupportTicketWhereInput {
  assertPermission(ctx, "support:use");
  // Owners and admins see the whole company's tickets; others see their own.
  return ctx.permissions.has("members:manage") ? { organizationId: ctx.organizationId } : { organizationId: ctx.organizationId, createdById: ctx.userId };
}

export async function listTickets(ctx: TenantContext) {
  return db.supportTicket.findMany({ where: customerScope(ctx), orderBy: { updatedAt: "desc" }, take: 100, include: { createdBy: { select: { name: true } } } });
}

export async function getTicket(ctx: TenantContext, id: string) {
  const t = await db.supportTicket.findFirst({
    where: { ...customerScope(ctx), id },
    include: { messages: { where: { isInternalNote: false }, orderBy: { createdAt: "asc" }, include: { author: { select: { name: true, platformRole: true } } } } },
  });
  if (!t) throw new NotFoundError("Ticket");
  return t;
}

export async function createTicket(ctx: TenantContext, input: z.input<typeof ticketSchema>) {
  assertPermission(ctx, "support:use");
  const v = ticketSchema.parse(input);
  const priority = (await getEntitlements(ctx.organizationId)).features.has("support.priority") ? "HIGH" : "NORMAL";
  const ticket = await db.$transaction(async (tx) => {
    const t = await tx.supportTicket.create({ data: { organizationId: ctx.organizationId, subject: v.subject, category: v.category, createdById: ctx.userId, status: "OPEN", priority } });
    await tx.supportMessage.create({ data: { organizationId: ctx.organizationId, ticketId: t.id, authorId: ctx.userId, body: v.body } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "support.ticket.create", targetType: "support_ticket", targetId: t.id }, tx);
    return t;
  });
  const user = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true, name: true } });
  if (user) {
    await sendTemplatedEmail("support_confirmation", user.email, { name: user.name, reference: ref(ticket.number) }, { idempotencyKey: `ticket:${ticket.id}` }).catch((err) => logger.warn("support.confirmation_failed", { err: String(err) }));
  }
  return ticket;
}

export async function replyAsCustomer(ctx: TenantContext, id: string, body: string) {
  const t = await getTicket(ctx, id);
  const text = body.trim();
  if (text.length < 2) throw new SupportError("Write a message first.");
  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { organizationId: ctx.organizationId, ticketId: t.id, authorId: ctx.userId, body: text.slice(0, 5000) } });
    await tx.supportTicket.update({ where: { id: t.id }, data: { status: t.status === "CLOSED" || t.status === "RESOLVED" ? "OPEN" : "PENDING_STAFF", resolvedAt: null } });
  });
}

export async function closeTicketAsCustomer(ctx: TenantContext, id: string) {
  const t = await getTicket(ctx, id);
  await db.supportTicket.update({ where: { id: t.id }, data: { status: "CLOSED", resolvedAt: new Date() } });
}

// ── Staff ──────────────────────────────────────────────────────────────
export async function listTicketsForStaff(staff: StaffContext, f: { status?: string } = {}) {
  assertStaffPermission(staff, "admin:support:manage");
  const open: TicketStatus[] = ["OPEN", "PENDING_STAFF", "ESCALATED"];
  const where: Prisma.SupportTicketWhereInput = f.status === "all" ? {} : f.status === "waiting" ? { status: "PENDING_CUSTOMER" } : f.status === "closed" ? { status: { in: ["RESOLVED", "CLOSED"] } } : { status: { in: open } };
  return db.supportTicket.findMany({ where, orderBy: [{ priority: "desc" }, { updatedAt: "asc" }], take: 200, include: { organization: { select: { name: true } }, assignee: { select: { name: true } } } });
}

export async function getTicketForStaff(staff: StaffContext, id: string) {
  assertStaffPermission(staff, "admin:support:manage");
  const t = await db.supportTicket.findUnique({
    where: { id },
    include: {
      organization: { select: { id: true, name: true, usdotNumber: true } },
      createdBy: { select: { name: true, email: true } },
      assignee: { select: { name: true } },
      messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true, platformRole: true } } } },
    },
  });
  if (!t) throw new NotFoundError("Ticket");
  return t;
}

export async function staffReply(staff: StaffContext, id: string, input: { body: string; internal: boolean; status?: TicketStatus }) {
  const t = await getTicketForStaff(staff, id);
  const body = input.body.trim();
  if (body.length < 2) throw new SupportError("Write a message first.");
  const status: TicketStatus = input.status ?? (input.internal ? t.status : "PENDING_CUSTOMER");
  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { organizationId: t.organizationId, ticketId: t.id, authorId: staff.userId, body: body.slice(0, 5000), isInternalNote: input.internal } });
    await tx.supportTicket.update({ where: { id: t.id }, data: { status, assigneeId: t.assigneeId ?? staff.userId, resolvedAt: status === "RESOLVED" || status === "CLOSED" ? new Date() : null, escalatedAt: status === "ESCALATED" ? new Date() : t.escalatedAt } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, organizationId: t.organizationId, action: input.internal ? "admin.support.note" : "admin.support.reply", targetType: "support_ticket", targetId: t.id, metadata: { status } }, tx);
  });
  if (!input.internal && t.createdBy) {
    await sendTemplatedEmail("support_ticket_reply", t.createdBy.email, { name: t.createdBy.name, reference: ref(t.number), ticketUrl: `${brand.url}/app/help/${t.id}` }, { idempotencyKey: `ticket_reply:${t.id}:${Date.now()}` }).catch((err) => logger.warn("support.reply_email_failed", { err: String(err) }));
  }
}

export async function setTicketStatusAsStaff(staff: StaffContext, id: string, status: TicketStatus) {
  const t = await getTicketForStaff(staff, id);
  await db.$transaction(async (tx) => {
    await tx.supportTicket.update({ where: { id: t.id }, data: { status, resolvedAt: status === "RESOLVED" || status === "CLOSED" ? new Date() : null } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, organizationId: t.organizationId, action: "admin.support.status", targetType: "support_ticket", targetId: t.id, metadata: { status } }, tx);
  });
}
