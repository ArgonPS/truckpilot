"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext, requireStaff } from "@/server/auth/session";
import { closeTicketAsCustomer, createTicket, replyAsCustomer, setTicketStatusAsStaff, staffReply } from "@/server/modules/support";
import { formObject, toActionError, type ActionState } from "./_result";
import type { TicketStatus } from "@/generated/prisma/client";

export async function createTicketAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("support:use");
  let id: string;
  try {
    id = (await createTicket(ctx, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app/help");
  redirect(`/app/help/${id}?created=1`);
}

export async function replyTicketAction(ticketId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("support:use");
  try {
    await replyAsCustomer(ctx, ticketId, String(fd.get("body") ?? ""));
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/help/${ticketId}`);
  return { ok: true, message: "Reply sent." };
}

export async function closeTicketAction(ticketId: string): Promise<ActionState> {
  const ctx = await requireOrgContext("support:use");
  try {
    await closeTicketAsCustomer(ctx, ticketId);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/help/${ticketId}`);
  return { ok: true, message: "Ticket closed." };
}

export async function staffReplyAction(ticketId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:support:manage");
  try {
    const status = String(fd.get("status") ?? "") as TicketStatus | "";
    await staffReply(staff, ticketId, { body: String(fd.get("body") ?? ""), internal: fd.get("internal") === "on", status: status || undefined });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/support/${ticketId}`);
  return { ok: true, message: "Saved." };
}

export async function staffTicketStatusAction(ticketId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:support:manage");
  try {
    await setTicketStatusAsStaff(staff, ticketId, String(fd.get("status")) as TicketStatus);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/support/${ticketId}`);
  return { ok: true, message: "Status updated." };
}
