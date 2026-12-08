"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/sonner";

export function MfaSetup({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "verify">("idle");
  const [uri, setUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true); setError(null);
    const { data, error } = await authClient.twoFactor.enable({ password: String(new FormData(e.currentTarget).get("password")) });
    setPending(false);
    if (error || !data) return setError("Incorrect password.");
    if (data.method !== "totp") return setError("Authenticator setup is unavailable. Please contact support.");
    setUri(data.totpURI); setBackupCodes(data.backupCodes); setStep("verify");
  }
  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true); setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(new FormData(e.currentTarget).get("code")) });
    setPending(false);
    if (error) return setError("That code didn't work. Check your authenticator app and try again.");
    toast.success("Two-step verification is on.");
    setStep("idle"); router.refresh();
  }
  async function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true); setError(null);
    const { error } = await authClient.twoFactor.disable({ password: String(new FormData(e.currentTarget).get("password")) });
    setPending(false);
    if (error) return setError("Incorrect password.");
    toast.success("Two-step verification is off."); router.refresh();
  }

  if (enabled) {
    return (
      <form onSubmit={disable} className="grid gap-4">
        <p className="flex items-center gap-2 text-sm font-medium text-success"><ShieldCheckIcon className="size-4" /> Two-step verification is on.</p>
        <FormField id="pw-disable" label="Confirm your password to turn it off"><Input name="password" type="password" autoComplete="current-password" required /></FormField>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" variant="outline" className="w-fit" disabled={pending}>Turn off</Button>
      </form>
    );
  }
  if (step === "verify" && uri) {
    const secret = new URL(uri).searchParams.get("secret");
    return (
      <form onSubmit={verify} className="grid gap-4">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Open your authenticator app and add an account using this setup key: <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs break-all">{secret}</code></li>
          <li>Save these one-time backup codes somewhere safe:
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-md bg-muted p-3 font-mono text-xs sm:grid-cols-5">{backupCodes.map((c) => <span key={c}>{c}</span>)}</div>
          </li>
          <li>Enter the 6-digit code from the app to finish.</li>
        </ol>
        <FormField id="code" label="Authentication code"><Input name="code" inputMode="numeric" autoComplete="one-time-code" required /></FormField>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Verify and turn on</Button>
      </form>
    );
  }
  return (
    <form onSubmit={start} className="grid gap-4">
      <FormField id="pw-enable" label="Confirm your password"><Input name="password" type="password" autoComplete="current-password" required /></FormField>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Set up two-step verification</Button>
    </form>
  );
}
