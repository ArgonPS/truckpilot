"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { refundPaymentAction, type BillingActionState } from "@/server/actions/billing";

export function RefundForm({ paymentTransactionId, maxDollars }: { paymentTransactionId: string; maxDollars: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<BillingActionState, FormData>(async (prev, fd) => {
    const r = await refundPaymentAction(prev, fd);
    if (r.ok) {
      toast.success(r.message);
      setOpen(false);
    }
    return r;
  }, { ok: false });
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Refund</Button>;
  return (
    <form action={action} className="grid gap-2 text-xs" aria-label="Refund payment">
      <input type="hidden" name="paymentTransactionId" value={paymentTransactionId} />
      <label>Amount (USD, max {maxDollars})<Input name="amount" defaultValue={maxDollars} inputMode="decimal" className="mt-1 h-8" /></label>
      <label>Reason<Input name="reason" className="mt-1 h-8" required minLength={3} /></label>
      <div className="flex gap-2"><Button size="sm" variant="destructive" type="submit" disabled={pending}>Issue refund</Button><Button size="sm" type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      {state.message && !state.ok && <p role="alert" className="font-medium text-destructive">{state.message}</p>}
    </form>
  );
}
