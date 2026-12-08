"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { applyPublicValuesAction, checkPublicRecordAction, type CheckState } from "@/server/actions/carrier-profile";
import { formatDate } from "@/lib/format";

const SOURCE: Record<string, string> = { PUBLIC_RECORD: "Public record", CUSTOMER_PROVIDED: "You provided" };

export function PublicRecordPanel({ profile, canEdit }: {
  profile: { fields: { key: string; label: string; value: string | null; source: string | null }[]; lastSyncedAt: string | null; lastSyncSource: string | null } | null;
  canEdit: boolean;
}) {
  const [state, setState] = useState<CheckState>({ status: "idle" });
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, start] = useTransition();
  return (
    <section className="mt-8 rounded-xl border bg-card p-6" data-testid="public-record-panel">
      <h2 className="text-lg font-semibold text-primary">Carrier profile</h2>
      <p className="text-sm text-muted-foreground">Each value shows where it came from. Public data never overwrites what you entered unless you choose to apply it.</p>
      {profile ? (
        <dl className="mt-4 divide-y rounded-lg border text-sm">
          {profile.fields.map((f) => (
            <div key={f.key} className="flex flex-col gap-1 px-4 py-2 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-muted-foreground">{f.label}</dt>
              <dd className="flex items-center gap-2"><span className={f.value ? "" : "italic text-muted-foreground"}>{f.value ?? "Not set"}</span>{f.source && <Badge variant="outline">{SOURCE[f.source] ?? f.source}</Badge>}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No carrier profile yet.</p>
      )}
      {profile?.lastSyncedAt && <p className="mt-2 text-xs text-muted-foreground">Last public record: {formatDate(profile.lastSyncedAt, { dateStyle: "medium", timeStyle: "short" })}</p>}
      {canEdit && (
        <Button className="mt-4" variant="outline" disabled={pending} onClick={() => start(async () => { setSelected([]); setState(await checkPublicRecordAction()); })}>
          {pending ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check public record for changes
        </Button>
      )}
      {state.status === "message" && (
        <p className="mt-3 text-sm" role="status">{state.message} {state.upgrade && <Link href="/app/billing" className="text-accent underline">See plans</Link>}</p>
      )}
      {state.status === "found" && (
        <div className="mt-4 rounded-lg border p-4 text-sm">
          <p className="text-xs text-muted-foreground">Source: {state.isTestData ? "development test data" : state.source} · retrieved {formatDate(state.retrievedAt, { dateStyle: "medium", timeStyle: "short" })}</p>
          {state.changes.length === 0 ? (
            <p className="mt-2">Your profile matches the public record.</p>
          ) : (
            <>
              <p className="mt-2 font-medium">The public record differs from your profile:</p>
              <ul className="mt-2 grid gap-2">
                {state.changes.map((c) => (
                  <li key={c.field}>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1 size-4" checked={selected.includes(c.field)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.field] : s.filter((x) => x !== c.field)))} />
                      <span><strong>{c.label}:</strong> yours {c.current ?? "not set"}{c.currentSource === "CUSTOMER_PROVIDED" ? " (you provided)" : ""} → public record {c.public}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <Button className="mt-3" size="sm" disabled={!selected.length || pending || !state.snapshotId} onClick={() => start(async () => {
                const r = await applyPublicValuesAction(state.snapshotId!, selected);
                if (r.ok) { toast.success(r.message); setState({ status: "idle" }); } else toast.error(r.message);
              })}>Apply selected public values</Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
