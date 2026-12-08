"use client";
import { useState } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    await authClient.requestPasswordReset({ email: String(new FormData(e.currentTarget).get("email")), redirectTo: "/reset-password" });
    setPending(false);
    setSent(true); // Same response whether or not the account exists.
  }
  if (sent) {
    return (
      <div role="status">
        <h1 className="text-2xl font-bold text-primary">Check your email</h1>
        <p className="mt-2 text-muted-foreground">If an account exists for that address, we&apos;ve sent a link to reset your password. It expires in 30 minutes.</p>
        <p className="mt-6 text-sm"><Link className="text-accent underline" href="/login">Back to log in</Link></p>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold text-primary">Reset your password</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter your account email and we&apos;ll send you a reset link.</p>
      </div>
      <FormField id="email" label="Email"><Input name="email" type="email" autoComplete="email" required /></FormField>
      <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Send reset link</Button>
    </form>
  );
}
