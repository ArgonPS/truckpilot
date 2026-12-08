"use client";
import { useActionState, useEffect } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { updateEmailTemplateAction, updateSettingAction, type SettingsFormState } from "@/server/actions/admin-settings";

export function SettingForm({ settingKey, label, description, value }: { settingKey: string; label: string; description: string; value: string }) {
  const [state, action, pending] = useActionState<SettingsFormState, FormData>(updateSettingAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); }, [state]);
  const id = `setting-${settingKey.replace(/\W/g, "-")}`;
  return (
    <form action={action} className="grid gap-2 rounded-xl border bg-card p-5" aria-labelledby={`${id}-label`}>
      <input type="hidden" name="key" value={settingKey} />
      <label id={`${id}-label`} htmlFor={id} className="font-semibold">{label} <span className="font-mono text-xs font-normal text-muted-foreground">{settingKey}</span></label>
      <p className="text-sm text-muted-foreground">{description}</p>
      <Textarea id={id} name="value" defaultValue={value} rows={Math.min(18, value.split("\n").length + 1)} className="font-mono text-xs" spellCheck={false} />
      {state.message && !state.ok && <p role="alert" className="text-sm font-medium text-destructive">{state.message}</p>}
      <Button type="submit" size="sm" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save</Button>
    </form>
  );
}

export function EmailTemplateForm({ templateKey, description, variables, subject, bodyText }: { templateKey: string; description: string; variables: string[]; subject: string; bodyText: string }) {
  const [state, action, pending] = useActionState<SettingsFormState, FormData>(updateEmailTemplateAction, { ok: false });
  useEffect(() => { if (state.ok) toast.success(state.message); }, [state]);
  return (
    <form action={action} className="grid gap-2 rounded-xl border bg-card p-5" aria-label={`Edit ${templateKey} email`}>
      <input type="hidden" name="key" value={templateKey} />
      <p className="font-semibold">{templateKey}</p>
      <p className="text-sm text-muted-foreground">{description} Variables: {variables.map((v) => <code key={v} className="mr-1 font-mono text-xs">{`{{${v}}}`}</code>)}</p>
      <label className="text-sm font-medium" htmlFor={`${templateKey}-subject`}>Subject</label>
      <Input id={`${templateKey}-subject`} name="subject" defaultValue={subject} />
      <label className="text-sm font-medium" htmlFor={`${templateKey}-body`}>Body (plain text)</label>
      <Textarea id={`${templateKey}-body`} name="bodyText" defaultValue={bodyText} rows={8} />
      {state.message && !state.ok && <p role="alert" className="text-sm font-medium text-destructive">{state.message}</p>}
      <Button type="submit" size="sm" className="w-fit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Save template</Button>
    </form>
  );
}
