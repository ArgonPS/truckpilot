"use client";
import { useRef, useTransition } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { closeTicketAction, createTicketAction, replyTicketAction, staffReplyAction, staffTicketStatusAction } from "@/server/actions/support";

export function NewTicketForm({ categories }: { categories: [string, string][] }) {
  const [state, action, pending] = useAction(createTicketAction);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="new-ticket-form">
      <TextField name="subject" label="Subject" required maxLength={160} error={e.subject} />
      <SelectField name="category" label="Topic" options={categories} error={e.category} />
      <TextAreaField name="body" label="How can we help?" required rows={5} maxLength={5000} error={e.body} hint="Please don't include Social Security numbers, full license numbers or payment card details." />
      <div className="flex justify-end"><SubmitButton pending={pending}>Send request</SubmitButton></div>
    </form>
  );
}

export function ReplyForm({ ticketId, staff = false }: { ticketId: string; staff?: boolean }) {
  const ref = useRef<HTMLFormElement>(null);
  const [, action, pending] = useAction(staff ? staffReplyAction.bind(null, ticketId) : replyTicketAction.bind(null, ticketId), { onSuccess: () => ref.current?.reset() });
  return (
    <form ref={ref} action={action} className="grid gap-3" data-testid="reply-form">
      <TextAreaField name="body" label={staff ? "Reply or internal note" : "Reply"} required rows={4} maxLength={5000} />
      {staff && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-2"><Checkbox id="internal" name="internal" /><Label htmlFor="internal">Internal note (not visible to the customer)</Label></div>
          <SelectField name="status" label="Set status" options={[["", "Waiting on customer (default)"], ["PENDING_STAFF", "Waiting on us"], ["ESCALATED", "Escalated"], ["RESOLVED", "Resolved"]]} />
        </div>
      )}
      <div className="flex justify-end"><SubmitButton pending={pending}>{staff ? "Save" : "Send reply"}</SubmitButton></div>
    </form>
  );
}

export function CloseTicketButton({ ticketId }: { ticketId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => start(async () => {
      const r = await closeTicketAction(ticketId);
      if (r.ok) toast.success(r.message ?? "Closed."); else toast.error(r.message ?? "Couldn't close.");
    })}>Close request</Button>
  );
}

export function StaffStatusForm({ ticketId, current }: { ticketId: string; current: string }) {
  const [, action, pending] = useAction(staffTicketStatusAction.bind(null, ticketId));
  return (
    <form action={action} className="flex items-end gap-2">
      <SelectField name="status" label="Status" defaultValue={current} options={[["OPEN", "Open"], ["PENDING_STAFF", "Waiting on us"], ["PENDING_CUSTOMER", "Waiting on customer"], ["ESCALATED", "Escalated"], ["RESOLVED", "Resolved"], ["CLOSED", "Closed"]]} className="flex-1" />
      <SubmitButton pending={pending} variant="secondary">Update</SubmitButton>
    </form>
  );
}
