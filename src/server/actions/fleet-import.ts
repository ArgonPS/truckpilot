"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { importFleet, type ImportPreview } from "@/server/modules/fleet-import";
import { toActionError, type ActionState } from "./_result";

export type ImportState = ActionState & { preview?: ImportPreview };

export async function importFleetAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const kind = fd.get("kind") === "vehicles" ? "vehicles" : "drivers";
  const ctx = await requireOrgContext(kind === "drivers" ? "drivers:write" : "vehicles:write");
  try {
    const preview = await importFleet(ctx, kind, String(fd.get("csv") ?? ""), fd.get("commit") === "1");
    if (preview.imported) {
      revalidatePath(`/app/${kind}`);
      return { ok: true, message: `Imported ${preview.imported} ${kind}.`, preview };
    }
    return { ok: true, preview };
  } catch (err) {
    return toActionError(err);
  }
}
