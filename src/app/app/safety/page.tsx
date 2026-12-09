import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { listPublicSafety } from "@/server/modules/operations";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Public records" };

export default async function SafetyPage() {
  const ctx = await requireOrgContext("org:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.public_safety") && !ent.features.has("feature.public_record")) {
    return (<><PageHeader title="Public records" /><UpgradeNotice feature="feature.public_safety" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const data = ent.features.has("feature.public_safety") ? await listPublicSafety(ctx) : { inspections: [], crashes: [], internalInspections: [], accidents: [], events: [] };
  return (
    <>
      <PageHeader title="Public records" description="Government-sourced rows come from FMCSA public files and show the source and retrieval date. Rows you enter are labeled as your records. A blank feed means the data was unavailable, not that a violation occurred. No score is calculated." />
      <section className="mb-8">
        <h2 className="font-semibold">Public record changes</h2>
        {data.events.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No changes stored yet. The first successful check is a baseline and does not send an alert.</p> : (
          <ul className="mt-2 space-y-2 text-sm">{data.events.map((e) => <li key={e.id}>{formatDate(e.retrievedAt)} · {e.label}: {e.previousValue ?? "blank"} → {e.currentValue ?? "blank"} · {e.source}</li>)}</ul>
        )}
      </section>
      <section className="mb-8">
        <h2 className="font-semibold">Roadside inspections from FMCSA</h2>
        <p className="mt-1 text-xs text-muted-foreground">Violation descriptions are not in the inspection file we import. The count is the total published on that row, when the file includes it.</p>
        {data.inspections.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None imported. The public file may be unavailable for this USDOT number.</p> : (
          <ul className="mt-2 space-y-2 text-sm">{data.inspections.map((i) => (
            <li key={i.id}>{i.inspectedOn ? formatDate(i.inspectedOn) : "Date not in the file"} · {i.location ?? "Location not in the file"} · level {i.level ?? "not listed"} · violations {i.violationCount ?? "not listed"} · out of service {i.outOfService === null ? "not listed" : i.outOfService ? "yes" : "no"} · {i.source} · retrieved {formatDate(i.retrievedAt)}</li>
          ))}</ul>
        )}
      </section>
      <section className="mb-8">
        <h2 className="font-semibold">Crashes from FMCSA</h2>
        {data.crashes.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None imported.</p> : (
          <ul className="mt-2 space-y-2 text-sm">{data.crashes.map((c) => (
            <li key={c.id}>{c.crashDate ? formatDate(c.crashDate) : "Date not in the file"} · {c.location ?? "Location not in the file"} · {c.classification ?? "No classification in the file"} · fatalities {c.fatalities ?? "not listed"} · injuries {c.injuries ?? "not listed"} · tow {c.towAway === null ? "not listed" : c.towAway ? "yes" : "no"} · {c.source}</li>
          ))}</ul>
        )}
      </section>
      <section>
        <h2 className="font-semibold">Records you entered</h2>
        <p className="mt-2 text-sm text-muted-foreground">{data.internalInspections.length} inspection logs and {data.accidents.length} accident-register rows. These are not government records.</p>
      </section>
    </>
  );
}
