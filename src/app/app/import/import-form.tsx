"use client";
import { useActionState, useRef, useState } from "react";
import { SubmitButton } from "@/components/app/submit-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { importFleetAction, type ImportState } from "@/server/actions/fleet-import";

export function ImportForm({ kind }: { kind: "drivers" | "vehicles" }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importFleetAction, { ok: false });
  const [csv, setCsv] = useState("");
  const commitRef = useRef<HTMLInputElement>(null);
  const p = state.preview;
  const canCommit = p && !p.imported && p.valid > 0 && p.errors.length === 0;
  return (
    <form action={action} className="grid gap-4" data-testid="import-form">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="commit" ref={commitRef} defaultValue="0" />
      <div className="grid gap-1.5">
        <label className="text-sm font-medium" htmlFor="csv-file">Choose a CSV file</label>
        <input id="csv-file" type="file" accept=".csv,text/csv" data-testid="csv-file" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setCsv(await f.text());
        }} />
      </div>
      <div className="grid gap-1.5">
        <label className="text-sm font-medium" htmlFor="csv-text">Or paste CSV</label>
        <Textarea id="csv-text" name="csv" rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} className="font-mono text-xs" required />
      </div>
      <div className="flex gap-2">
        <SubmitButton pending={pending} variant="outline" onClick={() => { if (commitRef.current) commitRef.current.value = "0"; }}>Check file</SubmitButton>
        {canCommit && <Button type="submit" disabled={pending} data-testid="import-commit" onClick={() => { if (commitRef.current) commitRef.current.value = "1"; }}>Import {p.valid} {kind}</Button>}
      </div>
      {!state.ok && state.message && <p className="text-sm text-destructive" role="alert">{state.message}</p>}
      {p && (
        <div className="grid gap-2 rounded-lg border p-3 text-sm" data-testid="import-preview" aria-live="polite">
          {p.imported ? <p className="font-medium text-success">Imported {p.imported} {kind}.</p> : <p>{p.valid} row(s) ready{p.errors.length ? `, ${p.errors.length} problem(s) to fix first` : ""}.</p>}
          {p.limitMessage && <p className="text-warning">{p.limitMessage}</p>}
          {p.truncated && <p className="text-warning">Only the first 500 rows were read. Import the rest in another file.</p>}
          {p.ignoredColumns.length > 0 && <p className="text-xs text-muted-foreground">Ignored columns: {p.ignoredColumns.join(", ")}</p>}
          {p.errors.length > 0 && <ul className="list-disc pl-5 text-destructive">{p.errors.slice(0, 50).map((e, i) => <li key={i}>{e.row ? `Row ${e.row}: ` : ""}{e.message}</li>)}</ul>}
        </div>
      )}
    </form>
  );
}
