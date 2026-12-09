import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { listClearinghouse } from "@/server/modules/operations";
import { fleetOptions } from "@/server/modules/options";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { clearinghouseForm } from "@/server/actions/operations";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Clearinghouse records" };

export default async function ClearinghousePage() {
  const ctx = await requireOrgContext("drivers:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.clearinghouse")) {
    return (<><PageHeader title="Clearinghouse records" /><UpgradeNotice feature="feature.clearinghouse" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const [{ queries, deadlinesValidated, officialUrl }, options] = await Promise.all([listClearinghouse(ctx), fleetOptions(ctx)]);
  return (
    <>
      <PageHeader title="Clearinghouse records" description="Store the queries you run. TruckPilot Pro does not query the Clearinghouse and does not submit records." />
      <p className="mb-4 text-sm">Official site: <a className="underline" href={officialUrl}>clearinghouse.fmcsa.dot.gov</a></p>
      <p className="mb-6 text-sm text-muted-foreground">{deadlinesValidated ? "A reviewer has allowed next-date calculation for annual queries." : "Next-query dates are not calculated. That stays off until a qualified reviewer approves the deadline rule."}</p>
      {ctx.permissions.has("drivers:write") && (
        <form action={clearinghouseForm} className="mb-8 grid max-w-xl gap-2">
          <NativeSelect name="driverId" aria-label="Driver" required defaultValue={options.drivers[0]?.id ?? ""}>
            {options.drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </NativeSelect>
          <NativeSelect name="kind" aria-label="Query type" defaultValue="PRE_EMPLOYMENT">
            <option value="PRE_EMPLOYMENT">Pre-employment query record</option>
            <option value="ANNUAL">Annual query record</option>
            <option value="OTHER">Other query record</option>
          </NativeSelect>
          <Input name="completedOn" type="date" aria-label="Completed on" />
          <Textarea name="notes" placeholder="Notes" />
          <Button type="submit">Save record</Button>
        </form>
      )}
      <ul className="space-y-2 text-sm">
        {queries.map((q) => <li key={q.id}>{q.driver.firstName} {q.driver.lastName} · {q.kind} · completed {q.completedOn ? formatDate(q.completedOn) : "not set"} · next {q.nextDueOn ? formatDate(q.nextDueOn) : "not calculated"}</li>)}
      </ul>
    </>
  );
}
