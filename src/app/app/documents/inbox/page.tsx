import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { ensureIntakeAddress, listUnfiled } from "@/server/modules/operations";
import { fleetOptions } from "@/server/modules/options";
import { getEntitlements } from "@/server/modules/billing";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { fileUnfiledForm } from "@/server/actions/operations";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";

export const metadata: Metadata = { title: "Unfiled documents" };

export default async function InboxPage() {
  const ctx = await requireOrgContext("documents:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.document_intake")) {
    return (<><PageHeader title="Unfiled documents" /><UpgradeNotice feature="feature.document_intake" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const [address, rows, options] = await Promise.all([ensureIntakeAddress(ctx), listUnfiled(ctx), fleetOptions(ctx)]);
  return (
    <>
      <PageHeader title="Unfiled documents" description="Forward a PDF or photo to this address from an email on your company account. Nothing is filed until you choose the folder, the person or truck, and the expiration date." />
      <p className="mb-6 rounded-lg border bg-muted/40 p-3 font-mono text-sm">{address}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No documents are waiting.</p> : (
        <ul className="space-y-4">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl border p-4">
              <p className="font-medium">{row.fileName}</p>
              <p className="text-xs text-muted-foreground">From {row.message.fromEmail}. Scanned {row.scanStatus.toLowerCase()}.</p>
              <form action={fileUnfiledForm} className="mt-3 grid gap-2 md:grid-cols-2">
                <input type="hidden" name="unfiledId" value={row.id} />
                <Input name="title" defaultValue={row.fileName} aria-label="Title" required />
                <NativeSelect name="category" aria-label="Category" defaultValue="GENERAL">
                  {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </NativeSelect>
                <NativeSelect name="driverId" aria-label="Driver" defaultValue="">
                  <option value="">Company record</option>
                  {options.drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </NativeSelect>
                <NativeSelect name="vehicleId" aria-label="Vehicle" defaultValue="">
                  <option value="">No vehicle</option>
                  {options.vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </NativeSelect>
                <Input name="expiresOn" type="date" aria-label="Expiration date" />
                <Button type="submit">File this document</Button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
