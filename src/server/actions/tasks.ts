"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/server/auth/session";
import { addTaskComment, assignTask, completeTask, createCustomTask, deleteCustomTask, linkEvidence, setTaskStatus } from "@/server/modules/tasks";
import { formObject, toActionError, type ActionState } from "./_result";

const refresh = (id?: string) => {
  revalidatePath("/app/compliance");
  revalidatePath("/app");
  if (id) revalidatePath(`/app/compliance/${id}`);
};

export async function completeTaskAction(taskId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await completeTask(ctx, taskId, formObject(fd));
  } catch (err) {
    return toActionError(err);
  }
  refresh(taskId);
  return { ok: true, message: "Task completed." };
}

export async function setTaskStatusAction(taskId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await setTaskStatus(ctx, taskId, String(fd.get("status")) as "IN_PROGRESS", String(fd.get("reason") ?? "") || null);
  } catch (err) {
    return toActionError(err);
  }
  refresh(taskId);
  return { ok: true, message: "Status updated." };
}

export async function commentTaskAction(taskId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await addTaskComment(ctx, taskId, String(fd.get("body") ?? ""));
  } catch (err) {
    return toActionError(err);
  }
  refresh(taskId);
  return { ok: true, message: "Comment added." };
}

export async function assignTaskAction(taskId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await assignTask(ctx, taskId, String(fd.get("assigneeId") ?? "") || null);
  } catch (err) {
    return toActionError(err);
  }
  refresh(taskId);
  return { ok: true, message: "Assignment saved." };
}

export async function linkEvidenceAction(taskId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await linkEvidence(ctx, taskId, String(fd.get("documentId") ?? ""));
  } catch (err) {
    return toActionError(err);
  }
  refresh(taskId);
  return { ok: true, message: "Document attached." };
}

export async function createTaskAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  let id: string;
  try {
    id = (await createCustomTask(ctx, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  refresh();
  redirect(`/app/compliance/${id}`);
}

export async function deleteTaskAction(taskId: string): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await deleteCustomTask(ctx, taskId);
  } catch (err) {
    return toActionError(err);
  }
  refresh();
  redirect("/app/compliance");
}
