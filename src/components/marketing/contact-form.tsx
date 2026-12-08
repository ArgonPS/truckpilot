"use client";
import { useActionState } from "react";
import { CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { submitContact, type ContactState } from "@/server/actions/contact";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";

export function ContactForm({ topic }: { topic?: string }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(submitContact, { ok: false });
  if (state.ok) {
    return (
      <div role="status" className="flex gap-3 rounded-xl border bg-success-soft p-6 text-sm">
        <CheckCircle2Icon className="size-5 text-success" />
        <p>{state.message}</p>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-4 rounded-2xl border bg-card p-6 shadow-sm" noValidate>
      <input type="hidden" name="topic" value={topic ?? "general"} />
      <div className="hidden" aria-hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="name" label="Full name" error={state.errors?.name}><Input name="name" autoComplete="name" required /></FormField>
        <FormField id="email" label="Email" error={state.errors?.email}><Input name="email" type="email" autoComplete="email" required /></FormField>
        <FormField id="company" label="Company (optional)"><Input name="company" autoComplete="organization" /></FormField>
        <FormField id="phone" label="Phone (optional)"><Input name="phone" type="tel" autoComplete="tel" /></FormField>
      </div>
      <FormField id="message" label="How can we help?" error={state.errors?.message}><Textarea name="message" rows={5} required /></FormField>
      {state.message && <p role="alert" className="text-sm text-destructive">{state.message}</p>}
      <Button type="submit" variant="accent" disabled={pending} className="sm:w-fit">{pending && <Loader2Icon className="animate-spin" />} Send message</Button>
      <p className="text-xs text-muted-foreground">Please don&apos;t include driver personal information or documents in this form.</p>
    </form>
  );
}
