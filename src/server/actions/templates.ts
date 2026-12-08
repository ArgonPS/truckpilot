"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { saveTemplate } from "@/server/modules/templates";
import { formObject, toActionError, type ActionState } from "./_result";

export async function saveTemplateAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  let newId: string;
  try {
    newId = (await saveTemplate(staff, id, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/admin/templates");
  revalidatePath("/app/templates");
  if (!id) redirect(`/admin/templates/${newId}`);
  return { ok: true, message: "Template saved." };
}
