"use client";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { SparklesIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { SubmitButton } from "@/components/app/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { askAssistantAction, escalateAction, rateAnswerAction, recordHelpfulAction, type AskState } from "@/server/actions/knowledge";

export function HelpfulButtons({ slug }: { slug: string }) {
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (done) return <p className="text-sm text-muted-foreground">Thanks for the feedback.</p>;
  const send = (v: boolean) => start(async () => {
    await recordHelpfulAction(slug, v);
    setDone(true);
  });
  return (
    <div className="flex items-center gap-2 text-sm">
      <span>Was this helpful?</span>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => send(true)}><ThumbsUpIcon /> Yes</Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => send(false)}><ThumbsDownIcon /> No</Button>
    </div>
  );
}

export function AssistantForm() {
  const [state, action, pending] = useActionState<AskState, FormData>(askAssistantAction, { ok: false });
  const [rated, setRated] = useState(false);
  const [busy, start] = useTransition();
  const r = state.reply;
  return (
    <div className="grid gap-4" data-testid="assistant">
      <form action={action} className="grid gap-2">
        <label htmlFor="assistant-q" className="text-sm font-medium">Ask a question about using TruckPilot Pro</label>
        <Textarea id="assistant-q" name="question" rows={3} maxLength={1000} required defaultValue={state.question} placeholder="For example: How do I add an expiration date to a document?" />
        <SubmitButton pending={pending} className="w-fit"><SparklesIcon /> Ask</SubmitButton>
        <p className="text-xs text-muted-foreground">Answers come only from our help articles and may be incomplete. The assistant can&apos;t give legal advice. Check official sources on ecfr.gov and fmcsa.dot.gov.</p>
      </form>
      {!state.ok && state.message && <p className="text-sm text-destructive" role="alert">{state.message}</p>}
      {r && (
        <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 text-sm" data-testid="assistant-answer" aria-live="polite">
          {r.isTestData && <Badge variant="test" className="w-fit">Test data</Badge>}
          <p className="whitespace-pre-line">{r.answer}</p>
          {r.articles.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground">{r.answerable ? "Based on" : "These articles might help"}</p>
              <ul className="mt-1 list-disc pl-5">{r.articles.map((a) => <li key={a.slug}><Link href={`/help-center/${a.slug}`} className="text-accent underline" target="_blank">{a.title}</Link></li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!rated && r.answerable && <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => start(async () => { await rateAnswerAction(r.id, true); setRated(true); })}><ThumbsUpIcon /> Helpful</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => start(async () => { await rateAnswerAction(r.id, false); setRated(true); })}><ThumbsDownIcon /> Not helpful</Button>
            </>}
            <Button size="sm" variant="ghost" disabled={busy} data-testid="assistant-escalate" onClick={() => start(async () => {
              const res = await escalateAction(r.id);
              if (res && !res.ok) toast.error(res.message);
            })}>Send to support team</Button>
          </div>
        </div>
      )}
    </div>
  );
}
