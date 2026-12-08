"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export default function TwoFactorPage() {
  const router = useRouter();
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
    setPending(true);
    const { error } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice: false });
    setPending(false);
    if (error) return setError("That code didn't work. Please try again.");
    router.push("/app");
    router.refresh();
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold text-primary">Two-step verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">{useBackup ? "Enter one of your backup codes." : "Enter the 6-digit code from your authenticator app."}</p>
      </div>
      <FormField id="code" label={useBackup ? "Backup code" : "Authentication code"}>
        <Input name="code" inputMode={useBackup ? "text" : "numeric"} autoComplete="one-time-code" required autoFocus />
      </FormField>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Verify</Button>
      <button type="button" className="text-sm text-accent underline underline-offset-4" onClick={() => setUseBackup((v) => !v)}>
        {useBackup ? "Use authenticator app instead" : "Use a backup code"}
      </button>
    </form>
  );
}
