"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { AlertTriangleIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface CarrierRecord {
  usdotNumber: string; legalName: string | null; dbaName: string | null; mcNumber: string | null;
  physicalAddress: { city: string | null; state: string | null } | null; carrierOperation: string | null;
  operatingAuthorityStatus: string | null; powerUnits: number | null; drivers: number | null; safetyRating: string | null;
  inspections: { vehicle: number | null; driver: number | null } | null;
}
type Result =
  | { status: "found"; record: CarrierRecord; source: string; sourceLabel?: string; isTestData: boolean; retrievedAt: string }
  | { status: "not_found"; isTestData: boolean }
  | { status: "unavailable"; reason: string }
  | { status: "error"; message: string };

const Unavailable = () => <span className="text-muted-foreground italic">Not available in public record</span>;

export function DotLookupForm({ compact = false, className }: { compact?: boolean; className?: string }) {
  const inputId = useId();
  const [usdot, setUsdot] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = usdot.replace(/\D/g, "");
    if (!value) return setResult({ status: "error", message: "Enter your USDOT number (digits only)." });
    setPending(true);
    setResult(null);
    try {
      const res = await fetch(`/api/carriers/lookup?usdot=${encodeURIComponent(value)}`);
      const body = await res.json();
      setResult(res.ok ? body : { status: "error", message: body?.error?.message ?? "Lookup failed. Please try again." });
    } catch {
      setResult({ status: "error", message: "We couldn't reach the lookup service. Please try again." });
    } finally {
      setPending(false);
    }
  }

  const r = result?.status === "found" ? result.record : null;
  return (
    <div className={className}>
      <form onSubmit={onSubmit} className={cn("flex flex-col gap-2 sm:flex-row", !compact && "rounded-xl border bg-card p-2 shadow-sm")} role="search" aria-label="Company lookup">
        <label htmlFor={inputId} className="sr-only">USDOT number</label>
        <Input
          id={inputId} inputMode="numeric" autoComplete="off" placeholder="Enter your USDOT number" value={usdot}
          onChange={(e) => setUsdot(e.target.value)} className="h-12 border-0 text-base shadow-none sm:flex-1" maxLength={10}
        />
        <Button type="submit" size="lg" variant="accent" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <SearchIcon />} Look up my company
        </Button>
      </form>
      <div aria-live="polite" className="mt-4">
        {result?.status === "error" && <p className="text-sm text-destructive">{result.message}</p>}
        {result?.status === "not_found" && (
          <div className="rounded-xl border bg-card p-5 text-sm">
            <p className="font-medium">We couldn&apos;t find that USDOT number in the available public data.</p>
            <p className="mt-1 text-muted-foreground">Double-check the number, or <Link className="text-accent underline" href="/assessment?manual=1">continue without a USDOT number</Link>.</p>
          </div>
        )}
        {result?.status === "unavailable" && (
          <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-5 text-sm">
            <AlertTriangleIcon className="size-5 shrink-0 text-warning" />
            <div>
              <p className="font-medium">Public carrier data is temporarily unavailable.</p>
              <p className="mt-1">You can still <Link className="text-accent underline" href="/assessment?manual=1">enter your company details manually</Link> and get your free assessment.</p>
            </div>
          </div>
        )}
        {result?.status === "found" && r && (
          <div className="rounded-xl border bg-card p-5 text-left shadow-sm" data-testid="carrier-result">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold text-primary">{r.legalName ?? "Name not available"}</h3>
              {result.isTestData && <Badge variant="test">Test data</Badge>}
            </div>
            {r.dbaName && <p className="text-sm text-muted-foreground">DBA {r.dbaName}</p>}
            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {([
                ["USDOT number", r.usdotNumber],
                ["MC number", r.mcNumber],
                ["Location", r.physicalAddress?.city || r.physicalAddress?.state ? [r.physicalAddress?.city, r.physicalAddress?.state].filter(Boolean).join(", ") : null],
                ["Carrier operation", r.carrierOperation],
                ["Operating authority", r.operatingAuthorityStatus],
                ["Power units", r.powerUnits],
                ["Drivers", r.drivers],
                ["Safety rating", r.safetyRating ?? (r.usdotNumber ? "Not rated / not available" : null)],
                ["Inspections (24 mo.)", r.inspections ? `${r.inspections.vehicle ?? "—"} vehicle · ${r.inspections.driver ?? "—"} driver` : null],
              ] as const).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{k}</dt>
                  <dd className="mt-0.5">{v === null || v === undefined || v === "" ? <Unavailable /> : String(v)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">
              Source: {result.isTestData ? "Mock provider (development test data, not a real carrier)" : result.sourceLabel || "FMCSA public data"} · Retrieved {formatDate(result.retrievedAt, { dateStyle: "medium", timeStyle: "short" })}.
              Missing information is not an indication of a violation.
            </p>
            <Button className="mt-4" variant="accent" asChild>
              <Link href={`/assessment?usdot=${r.usdotNumber}`}>Continue to my free assessment</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
