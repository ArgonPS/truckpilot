import type { Metadata } from "next";
import { ShieldAlertIcon } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { MfaSetup } from "./mfa-setup";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage({ searchParams }: PageProps<"/app/settings/security">) {
  const user = await requireUser();
  const { mfa } = await searchParams;
  return (
    <div className="grid gap-6">
      {mfa === "required" && (
        <div role="alert" className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm">
          <ShieldAlertIcon className="size-5 shrink-0 text-warning" />
          <p>Staff administrator accounts must turn on two-step verification before using the staff console.</p>
        </div>
      )}
      <section className="rounded-xl border bg-card p-6">
        <h2 className="font-semibold">Two-step verification</h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">Add a one-time code from an authenticator app when you sign in.</p>
        <MfaSetup enabled={user.twoFactorEnabled} />
      </section>
    </div>
  );
}
