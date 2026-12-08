import type { Metadata } from "next";
import Link from "next/link";
import { MailCheckIcon } from "lucide-react";

export const metadata: Metadata = { title: "Verify your email" };

export default function VerifyEmailPage() {
  return (
    <div className="text-center">
      <MailCheckIcon className="mx-auto size-10 text-accent" />
      <h1 className="mt-4 text-2xl font-bold text-primary">Verify your email</h1>
      <p className="mt-2 text-muted-foreground">We sent a verification link to your email address. Open it to activate your account. The link expires in 24 hours.</p>
      <p className="mt-6 text-sm text-muted-foreground">Need a new link? <Link className="text-accent underline" href="/login">Log in</Link> and we&apos;ll send another.</p>
    </div>
  );
}
