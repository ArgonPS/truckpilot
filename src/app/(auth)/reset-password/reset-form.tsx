"use client";
import { useState } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export function ResetForm({ token }: { token?: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!token) return <p className="text-destructive">This reset link is invalid or has expired. <Link className="underline" href="/forgot-password">Request a new one</Link>.</p>;
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password"));
    if (password.length < 10) return setError("Use at least 10 characters.");
    if (password !== fd.get("confirm")) return setError("Passwords don't match.");
    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (error) return setError("This reset link is invalid or has expired.");
    setDone(true);
  }
  if (done) return <div role="status"><h1 className="text-2xl font-bold text-primary">Password updated</h1><p className="mt-2 text-muted-foreground">For your security, you&apos;ve been signed out of other devices.</p><Button className="mt-6" asChild><Link href="/login">Log in</Link></Button></div>;
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <h1 className="text-2xl font-bold text-primary">Choose a new password</h1>
      <FormField id="password" label="New password" hint="At least 10 characters."><Input name="password" type="password" autoComplete="new-password" required /></FormField>
      <FormField id="confirm" label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" required /></FormField>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Update password</Button>
    </form>
  );
}
