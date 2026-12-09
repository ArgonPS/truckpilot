"use client";
import { useParams } from "next/navigation";
import { useActionState } from "react";
import { publicApplicationAction, type OpState } from "@/server/actions/operations";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

export default function ApplyPage() {
  const params = useParams<{ token: string }>();
  const [state, action, pending] = useActionState<OpState, FormData>(publicApplicationAction, { ok: false });
  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-2xl font-bold">Driver application</h1>
      <p className="mt-2 text-sm text-muted-foreground">This form collects information for the carrier. It has not been reviewed as a legal employment application. Do not enter a Social Security number or a bank account number.</p>
      {state.ok ? <p className="mt-6">{state.message}</p> : (
        <form action={action} className="mt-6 grid gap-3">
          <input type="hidden" name="token" value={params.token} />
          <Input name="firstName" placeholder="First name" required />
          <Input name="lastName" placeholder="Last name" required />
          <Input name="email" type="email" placeholder="Email" required />
          <Input name="phone" placeholder="Phone" />
          <Input name="license" placeholder="License class and state, if you want to include them" />
          <Textarea name="experience" placeholder="Driving experience" />
          <Textarea name="employmentHistory" placeholder="Employment history" />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" className="mt-1" required /> I agree to send this information to the carrier that created this link.</label>
          <Button type="submit" disabled={pending}>Submit</Button>
          {state.message && <p className="text-sm text-destructive">{state.message}</p>}
        </form>
      )}
    </main>
  );
}
