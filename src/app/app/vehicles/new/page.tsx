import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { PageHeader } from "@/components/app/page-header";
import { VehicleForm } from "@/components/fleet/vehicle-forms";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add vehicle" };

export default async function NewVehiclePage({ searchParams }: PageProps<"/app/vehicles/new">) {
  await requireOrgContext("vehicles:write");
  const sp = await searchParams;
  return (
    <>
      <Link href="/app/vehicles" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Vehicles</Link>
      <PageHeader title="Add vehicle or trailer" description="A unit number or VIN is enough to start. Dates you add get reminders automatically." />
      <Card className="max-w-3xl"><CardContent className="pt-6"><VehicleForm vehicleId={null} values={{ type: sp.type === "TRAILER" ? "TRAILER" : "TRACTOR" }} /></CardContent></Card>
    </>
  );
}
