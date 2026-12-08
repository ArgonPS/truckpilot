"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Loader2Icon, MailCheckIcon } from "lucide-react";
import { registerAccount, type RegisterState } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export function RegisterForm({ usdot, companyName, fromAssessment, plan }: {
  usdot?: string; companyName?: string; fromAssessment?: boolean;
  plan?: { key: string; name: string; price: string; interval: "month" | "year" };
}) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerAccount, { ok: false });
  if (state.ok) {
    return (
      <div role="status" className="text-center">
        <MailCheckIcon className="mx-auto size-10 text-accent" />
        <h1 className="mt-4 text-2xl font-bold text-primary">Check your email</h1>
        <p className="mt-2 text-muted-foreground">If {state.email} can be used to register, we&apos;ve sent a verification link. Click it to activate your account.</p>
        {plan && <p className="mt-2 text-sm text-muted-foreground">After verifying, you&apos;ll review the {plan.name} plan and pay securely through Stripe. Nothing is charged until you confirm checkout.</p>}
        <p className="mt-6 text-sm"><Link className="text-accent underline" href="/login">Back to log in</Link></p>
      </div>
    );
  }
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold text-primary">Create your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">Already have one? <Link className="text-accent underline underline-offset-4" href="/login">Log in</Link></p>
      </div>
      {fromAssessment && <p className="rounded-lg bg-accent-soft p-3 text-sm" data-testid="register-from-assessment">Your assessment will be saved to your new account and your company details pre-filled. You can review and correct them anytime.</p>}
      {plan && (
        <p className="rounded-lg border p-3 text-sm" data-testid="register-plan">
          Selected plan: <strong>{plan.name}</strong>, {plan.price} per {plan.interval}. You&apos;ll confirm and pay on the next step after verifying your email. Cancel anytime.
          <input type="hidden" name="plan" value={plan.key} />
          <input type="hidden" name="interval" value={plan.interval} />
        </p>
      )}
      <FormField id="name" label="Full name" error={e.name}><Input name="name" autoComplete="name" required /></FormField>
      <FormField id="email" label="Business email" error={e.email}><Input name="email" type="email" autoComplete="email" required /></FormField>
      <FormField id="phone" label="Phone number" error={e.phone}><Input name="phone" type="tel" autoComplete="tel" required /></FormField>
      <div className="grid gap-4 sm:grid-cols-[1.5fr_1fr]">
        <FormField id="companyName" label="Company name" error={e.companyName}><Input name="companyName" autoComplete="organization" required defaultValue={companyName} /></FormField>
        <FormField id="usdotNumber" label="USDOT # (optional)" error={e.usdotNumber}><Input name="usdotNumber" inputMode="numeric" defaultValue={usdot} /></FormField>
      </div>
      <FormField id="password" label="Password" error={e.password} hint="At least 10 characters."><Input name="password" type="password" autoComplete="new-password" required /></FormField>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="acceptTerms" className="mt-0.5 size-4 accent-[var(--accent)]" aria-describedby={e.acceptTerms ? "terms-error" : undefined} />
        <span>I agree to the <Link href="/terms" className="text-accent underline" target="_blank">Terms of Service</Link> and <Link href="/privacy" className="text-accent underline" target="_blank">Privacy Policy</Link>.</span>
      </label>
      {e.acceptTerms && <p id="terms-error" role="alert" className="-mt-2 text-xs font-medium text-destructive">{e.acceptTerms}</p>}
      {state.message && <p role="alert" className="text-sm text-destructive">{state.message}</p>}
      <Button type="submit" variant="accent" size="lg" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Create account</Button>
    </form>
  );
}
