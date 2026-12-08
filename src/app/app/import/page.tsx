import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgContext } from "@/server/auth/session";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { Card, CardContent } from "@/components/ui/card";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import drivers and vehicles" };

export default async function ImportPage({ searchParams }: PageProps<"/app/import">) {
  const sp = await searchParams;
  const kind = sp.kind === "vehicles" ? "vehicles" : "drivers";
  const ctx = await requireOrgContext(kind === "drivers" ? "drivers:write" : "vehicles:write");
  const ent = await getEntitlements(ctx.organizationId);
  return (
    <>
      <PageHeader title="Import from CSV" description="Add many drivers or vehicles at once from a spreadsheet. We check every row before anything is saved." />
      <nav className="mb-4 flex gap-2 text-sm" aria-label="Import type">
        {(["drivers", "vehicles"] as const).map((k) => (
          <Link key={k} href={`/app/import?kind=${k}`} aria-current={k === kind ? "page" : undefined} className={`rounded-md border px-3 py-1 capitalize ${k === kind ? "bg-primary text-primary-foreground" : ""}`}>{k}</Link>
        ))}
      </nav>
      {!ent.features.has("feature.fleet") || !ent.access.canWrite ? <UpgradeNotice feature="feature.fleet" canManageBilling={ctx.permissions.has("billing:manage")} readOnly={!ent.access.canWrite} /> : (
        <Card>
          <CardContent className="grid gap-4 pt-6">
            <p className="text-sm text-muted-foreground">
              Start from the <a href={`/api/import/template/${kind}`} className="text-accent underline">CSV template</a>. Dates can be YYYY-MM-DD or MM/DD/YYYY.
              {kind === "drivers" && " Don't include Social Security or license numbers; TruckPilot Pro doesn't store them."}
            </p>
            <ImportForm kind={kind} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
