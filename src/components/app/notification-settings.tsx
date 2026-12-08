"use client";
import { useState } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { setReminderEmailsAction } from "@/server/actions/compliance-profile";

export function ReminderEmailForm({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [, action, pending] = useAction(setReminderEmailsAction);
  return (
    <form action={action} className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <Switch id="reminder-emails" checked={on} onCheckedChange={setOn} />
        {on && <input type="hidden" name="enabled" value="on" />}
        <Label htmlFor="reminder-emails">Email me a daily summary when something is coming due</Label>
      </div>
      <SubmitButton pending={pending} variant="secondary" size="sm">Save</SubmitButton>
    </form>
  );
}
