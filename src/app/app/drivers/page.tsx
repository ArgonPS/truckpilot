import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, SearchIcon, UsersIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listDrivers } from "@/server/modules/fleet";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { Expiry } from "@/components/app/expiry";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Drivers" };

const EMPLOYMENT: Record<string, string> = { EMPLOYEE: "Employee", OWNER_OPERATOR: "Owner-operator", CONTRACTOR: "Contract", TERMINATED: "Former" };

export default async function DriversPage({ searchParams }: PageProps<"/app/drivers">) {
  const ctx = await requireOrgContext("drivers:read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : undefined;
  const status = sp.status === "all" || sp.status === "ARCHIVED" ? sp.status : undefined;
  const [drivers, ent] = await Promise.all([listDrivers(ctx, { q, status }), getEntitlements(ctx.organizationId)]);
  const canAdd = ctx.permissions.has("drivers:write") && ent.access.canWrite && ent.features.has("feature.fleet");
  return (
    <>
      <PageHeader title="Drivers" description="License and medical certificate dates, record reviews and each driver's qualification file." actions={canAdd && <><Button variant="outline" asChild><Link href="/app/import?kind=drivers">Import from CSV</Link></Button><Button variant="accent" asChild><Link href="/app/drivers/new"><PlusIcon /> Add driver</Link></Button></>} />
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search" aria-label="Filter drivers">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search by name" aria-label="Search drivers" className="pl-8" />
        </div>
        <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status" className="sm:w-48">
          <option value="">Active and inactive</option>
          <option value="ARCHIVED">Archived</option>
          <option value="all">All</option>
        </NativeSelect>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      {drivers.length === 0 ? (
        <EmptyState icon={UsersIcon} title={q ? "No drivers match" : "No drivers yet"} description="Add each driver, including yourself if you drive, to track license and medical card dates." action={canAdd && !q ? <Button asChild><Link href="/app/drivers/new">Add your first driver</Link></Button> : undefined} />
      ) : (
        <Card>
          <Table data-testid="drivers-table">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="hidden sm:table-cell">License</TableHead>
                <TableHead>License expires</TableHead>
                <TableHead>Medical card expires</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drivers.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <Link href={`/app/drivers/${d.id}`} className="font-medium text-primary hover:underline">{d.firstName} {d.lastName}</Link>
                    {d.status !== "ACTIVE" && <Badge variant="secondary" className="ml-2">{d.status === "INACTIVE" ? "Inactive" : "Archived"}</Badge>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{EMPLOYMENT[d.employmentStatus]}</TableCell>
                  <TableCell className="hidden sm:table-cell">{d.licenseClass ? `${d.licenseClass === "NON_CDL" ? "Non-CDL" : `Class ${d.licenseClass}`}${d.licenseJurisdiction ? ` · ${d.licenseJurisdiction}` : ""}` : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell><Expiry date={d.licenseExpiresOn} /></TableCell>
                  <TableCell><Expiry date={d.medicalCertExpiresOn} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
