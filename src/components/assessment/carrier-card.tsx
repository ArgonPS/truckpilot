import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { CarrierRecord } from "@/server/providers/fmcsa/types";

const NA = () => <span className="text-muted-foreground italic">Not available from this source</span>;

/** Displays a public carrier record with its source and retrieval time. Missing values are labelled, not inferred. */
export function CarrierCard({ record: r, isTestData, retrievedAt, sourceLabel, children }: {
  record: CarrierRecord; isTestData: boolean; retrievedAt: string; sourceLabel: string; children?: React.ReactNode;
}) {
  const loc = r.physicalAddress ? [r.physicalAddress.city, r.physicalAddress.state].filter(Boolean).join(", ") : null;
  const rows: [string, string | number | null][] = [
    ["USDOT number", r.usdotNumber],
    ["MC number", r.mcNumber],
    ["Location", loc || null],
    ["USDOT status", r.registrationStatus],
    ["Carrier operation", r.carrierOperation],
    ["Operating authority", r.operatingAuthorityStatus],
    ["Power units", r.powerUnits],
    ["Drivers", r.drivers],
    ["Cargo", r.cargoCarried?.slice(0, 4).join(", ") ?? null],
    ["Last MCS-150 update", r.mcs150Date ? formatDate(r.mcs150Date, { dateStyle: "medium" }) : null],
    ["Safety rating", r.safetyRating],
  ];
  return (
    <div className="rounded-xl border bg-card p-5 text-left shadow-sm" data-testid="carrier-result">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold text-primary">{r.legalName ?? "Name not available"}</h3>
        {isTestData && <Badge variant="test">Test data</Badge>}
      </div>
      {r.dbaName && <p className="text-sm text-muted-foreground">DBA {r.dbaName}</p>}
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className="mt-0.5">{v === null || v === "" ? <NA /> : String(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-muted-foreground" data-testid="carrier-source">
        Source: {isTestData ? "development test data (fictitious carrier, not a real company)" : sourceLabel} · Retrieved{" "}
        {formatDate(retrievedAt, { dateStyle: "medium", timeStyle: "short" })}. Missing information is not an indication of a violation.
      </p>
      {children}
    </div>
  );
}
