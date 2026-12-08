import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { ORG_PERMISSIONS } from "@/server/auth/permissions";
import { getMemberForEdit, GRANTABLE_PERMISSIONS, roleGrants } from "@/server/modules/team";
import { NotFoundError } from "@/server/modules/scope";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AccessForm } from "./access-form";

export const metadata: Metadata = { title: "Team member access" };

export default async function MemberAccessPage({ params }: PageProps<"/app/settings/team/[memberId]">) {
  const { memberId } = await params;
  const ctx = await requireOrgContext("members:manage");
  let data;
  try {
    data = await getMemberForEdit(ctx, memberId);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const { member: m, drivers, vehicles } = data;
  const grants = roleGrants(m.role.key);
  return (
    <div className="grid gap-4">
      <Link href="/app/settings/team" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Team</Link>
      <Card>
        <CardHeader>
          <CardTitle>{m.user?.name ?? m.inviteEmail}</CardTitle>
          <CardDescription>{m.user?.email ?? m.inviteEmail} · currently {m.role.name}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {m.role.key === "org.owner" && ctx.roleKey !== "org.owner" ? <p className="text-sm text-muted-foreground">Only owners can change another owner&apos;s access.</p> : (
            <AccessForm
              memberId={m.id}
              role={m.role.key}
              canSetOwner={ctx.roleKey === "org.owner"}
              extras={m.extraPermissions}
              grantable={GRANTABLE_PERMISSIONS.map((k) => ({ key: k, label: ORG_PERMISSIONS[k] }))}
              drivers={drivers.map((d) => ({ id: d.id, label: `${d.firstName} ${d.lastName}` }))}
              vehicles={vehicles.map((v) => ({ id: v.id, label: v.unitNumber ? `Unit ${v.unitNumber}` : v.vin ? `VIN …${v.vin.slice(-6)}` : v.type.toLowerCase() }))}
              scopedDrivers={m.scopedDriverIds}
              scopedVehicles={m.scopedVehicleIds}
            />
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">What the {m.role.name.toLowerCase()} role can do</summary>
            <ul className="mt-2 list-disc pl-5 text-muted-foreground">{grants.map((g) => <li key={g}>{ORG_PERMISSIONS[g as keyof typeof ORG_PERMISSIONS] ?? g}</li>)}</ul>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
