import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { getCustomerDetail } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCents, formatDate } from "@/lib/format";
import { SuspendForm } from "./suspend-form";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerDetailPage({ params }: PageProps<"/admin/customers/[id]">) {
  const staff = await requireStaff("admin:customers:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const org = await getCustomerDetail(staff, id);
  if (!org) notFound();
  const sub = org.subscriptions[0];
  return (
    <>
      <PageHeader title={org.name} description={<>USDOT {org.usdotNumber ?? "—"} · <Badge variant={org.status === "SUSPENDED" ? "destructive" : "secondary"}>{org.status.toLowerCase()}</Badge></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Subscription</CardTitle></CardHeader>
          <CardContent className="text-sm">
            {sub ? (<dl className="grid grid-cols-2 gap-2"><dt className="text-muted-foreground">Plan</dt><dd>{sub.plan.name}</dd><dt className="text-muted-foreground">Status</dt><dd>{sub.status.toLowerCase()}</dd><dt className="text-muted-foreground">Price</dt><dd>{formatCents(sub.unitPriceCents)}/{sub.interval.toLowerCase()}</dd><dt className="text-muted-foreground">Period ends</dt><dd>{formatDate(sub.currentPeriodEnd)}</dd></dl>) : <p className="text-muted-foreground">No subscription.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Usage</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            <span className="text-muted-foreground">Drivers</span><span>{org._count.drivers}</span>
            <span className="text-muted-foreground">Vehicles</span><span>{org._count.vehicles}</span>
            <span className="text-muted-foreground">Documents</span><span>{org._count.documents}</span>
            <span className="text-muted-foreground">Tasks</span><span>{org._count.complianceTasks}</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Carrier profile</CardTitle></CardHeader>
          <CardContent className="text-sm">
            {org.carrierProfile ? (<><p>{org.carrierProfile.legalName ?? "—"}</p><p className="text-muted-foreground">Last sync {formatDate(org.carrierProfile.lastSyncedAt)} via {org.carrierProfile.lastSyncSource ?? "—"}</p></>) : <p className="text-muted-foreground">No carrier profile.</p>}
          </CardContent>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>Members</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y text-sm">
            {org.members.map((m) => (
              <li key={m.id} className="flex justify-between py-2"><span>{m.user?.name ?? m.inviteEmail} <span className="text-muted-foreground">{m.user?.email}</span></span><span className="text-muted-foreground">{m.role.name} · {m.status.toLowerCase()}</span></li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {staff.permissions.has("admin:customers:manage") && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Account status</CardTitle></CardHeader>
          <CardContent>
            {org.suspendedReason && <p className="mb-3 text-sm">Suspended {formatDate(org.suspendedAt)}: {org.suspendedReason}</p>}
            <SuspendForm organizationId={org.id} suspended={org.status === "SUSPENDED"} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
