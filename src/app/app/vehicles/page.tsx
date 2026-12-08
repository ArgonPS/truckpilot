import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, SearchIcon, TruckIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listVehicles } from "@/server/modules/fleet";
import { getEntitlements } from "@/server/modules/billing";
import { vehicleLabel } from "@/server/modules/options";
import { PageHeader } from "@/components/app/page-header";
import { Expiry } from "@/components/app/expiry";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Vehicles" };

const TYPE: Record<string, string> = { TRACTOR: "Tractor", STRAIGHT_TRUCK: "Straight truck", TRAILER: "Trailer", OTHER: "Other" };
const STATUS: Record<string, string> = { OUT_OF_SERVICE: "Out of service", SOLD: "Sold", ARCHIVED: "Archived" };

export default async function VehiclesPage({ searchParams }: PageProps<"/app/vehicles">) {
  const ctx = await requireOrgContext("vehicles:read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : undefined;
  const type = sp.type === "TRAILER" || sp.type === "POWER" ? sp.type : "all";
  const status = sp.status === "all" ? "all" : "active";
  const [vehicles, ent] = await Promise.all([listVehicles(ctx, { q, type, status }), getEntitlements(ctx.organizationId)]);
  const canAdd = ctx.permissions.has("vehicles:write") && ent.access.canWrite && ent.features.has("feature.fleet");
  return (
    <>
      <PageHeader title="Vehicles and trailers" description="Registration, periodic inspection and insurance dates, maintenance and inspection history." actions={canAdd && <><Button variant="outline" asChild><Link href="/app/import?kind=vehicles">Import from CSV</Link></Button><Button variant="accent" asChild><Link href="/app/vehicles/new"><PlusIcon /> Add vehicle</Link></Button></>} />
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search" aria-label="Filter vehicles">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Unit number, VIN or make" aria-label="Search vehicles" className="pl-8" />
        </div>
        <NativeSelect name="type" defaultValue={type} aria-label="Type" className="sm:w-44">
          <option value="all">Trucks and trailers</option>
          <option value="POWER">Trucks only</option>
          <option value="TRAILER">Trailers only</option>
        </NativeSelect>
        <NativeSelect name="status" defaultValue={status} aria-label="Status" className="sm:w-44">
          <option value="active">In fleet</option>
          <option value="all">Include sold and archived</option>
        </NativeSelect>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      {vehicles.length === 0 ? (
        <EmptyState icon={TruckIcon} title={q ? "No vehicles match" : "No vehicles yet"} description="Add trucks and trailers to track registration, inspection and insurance dates." action={canAdd && !q ? <Button asChild><Link href="/app/vehicles/new">Add your first vehicle</Link></Button> : undefined} />
      ) : (
        <Card>
          <Table data-testid="vehicles-table">
            <TableHeader>
              <TableRow>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden md:table-cell">Vehicle</TableHead>
                <TableHead>Registration</TableHead>
                <TableHead className="hidden sm:table-cell">Inspection due</TableHead>
                <TableHead className="hidden lg:table-cell">Insurance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vehicles.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <Link href={`/app/vehicles/${v.id}`} className="font-medium text-primary hover:underline">{vehicleLabel(v)}</Link>
                    {STATUS[v.status] && <Badge variant="secondary" className="ml-2">{STATUS[v.status]}</Badge>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{[TYPE[v.type], v.year, v.make, v.model].filter(Boolean).join(" · ")}</TableCell>
                  <TableCell><Expiry date={v.registrationExpiresOn} /></TableCell>
                  <TableCell className="hidden sm:table-cell"><Expiry date={v.inspectionExpiresOn} /></TableCell>
                  <TableCell className="hidden lg:table-cell"><Expiry date={v.insuranceExpiresOn} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
