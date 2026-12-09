import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgContext } from "@/server/auth/session";
import { listAccidents } from "@/server/modules/operations";
import { fleetOptions } from "@/server/modules/options";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { accidentForm } from "@/server/actions/operations";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Accident register" };

export default async function AccidentsPage() {
  const ctx = await requireOrgContext("org:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.accident_register")) {
    return (<><PageHeader title="Accident register" /><UpgradeNotice feature="feature.accident_register" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const [rows, options] = await Promise.all([listAccidents(ctx), fleetOptions(ctx)]);
  return (
    <>
      <PageHeader title="Accident register" description="A record you keep. Saving an accident does not assign fault, and it does not decide whether a drug test was required. Automated testing recommendations stay off until the rule is reviewed." actions={<Button variant="outline" asChild><Link href="/app/accidents/export">Download CSV</Link></Button>} />
      {ctx.permissions.has("org:update") && (
        <form action={accidentForm} className="mb-8 grid max-w-xl gap-2">
          <Input name="occurredAt" type="datetime-local" aria-label="Date and time" required />
          <Input name="location" placeholder="Location" required />
          <Textarea name="description" placeholder="What happened" required />
          <NativeSelect name="driverId" aria-label="Driver" defaultValue=""><option value="">Driver not listed</option>{options.drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</NativeSelect>
          <NativeSelect name="vehicleId" aria-label="Vehicle" defaultValue=""><option value="">Vehicle not listed</option>{options.vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</NativeSelect>
          <Input name="injuries" type="number" min={0} placeholder="Injuries reported" />
          <Input name="fatalities" type="number" min={0} placeholder="Fatalities reported" />
          <NativeSelect name="towed" aria-label="Towed" defaultValue="unknown"><option value="unknown">Towing unknown</option><option value="yes">Towed</option><option value="no">Not towed</option></NativeSelect>
          <Input name="insuranceClaimRef" placeholder="Insurance claim reference" />
          <Textarea name="correctiveAction" placeholder="Corrective action" />
          <Textarea name="notes" placeholder="Internal notes" />
          <NativeSelect name="postAccidentTest" aria-label="Post-accident test record" defaultValue="NOT_RECORDED">
            <option value="NOT_RECORDED">Post-accident test not recorded</option>
            <option value="COMPLETED">You recorded that a test was completed</option>
            <option value="NOT_APPLICABLE">You recorded that a test was not applicable</option>
          </NativeSelect>
          <Button type="submit">Save accident</Button>
        </form>
      )}
      <ul className="space-y-2 text-sm">
        {rows.map((r) => <li key={r.id}>{formatDate(r.occurredAt)} · {r.location} · {r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : "No driver"} · {r.vehicle?.unitNumber ?? "No vehicle"} · {r.description}</li>)}
      </ul>
    </>
  );
}
