"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [unverified, setUnverified] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "");
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({ email, password: String(fd.get("password") ?? "") });
    setPending(false);
    if (error) {
      if (error.status === 403) {
        setUnverified(email);
        return setError("Please verify your email first. We've sent you a new verification link.");
      }
      return setError(error.status === 429 ? "Too many attempts. Please wait a minute and try again." : "Incorrect email or password.");
    }
    router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/app");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold text-primary">Log in</h1>
        <p className="mt-1 text-sm text-muted-foreground">New here? <Link className="text-accent underline underline-offset-4" href="/register">Create an account</Link></p>
      </div>
      <FormField id="email" label="Email"><Input name="email" type="email" autoComplete="email" required /></FormField>
      <FormField id="password" label="Password"><Input name="password" type="password" autoComplete="current-password" required /></FormField>
      <div className="-mt-2 text-right text-sm"><Link className="text-accent underline underline-offset-4" href="/forgot-password">Forgot password?</Link></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {unverified && <p className="text-xs text-muted-foreground">Sent to {unverified}. Check your spam folder if you don&apos;t see it.</p>}
      <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Log in</Button>
    </form>
  );
}
