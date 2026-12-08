import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { PageHeader } from "@/components/app/page-header";
import { DriverForm } from "@/components/fleet/driver-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add driver" };

export default async function NewDriverPage() {
  await requireOrgContext("drivers:write");
  return (
    <>
      <Link href="/app/drivers" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Drivers</Link>
      <PageHeader title="Add driver" description="Only the name is required. Add dates now or later; reminders start as soon as a date is saved." />
      <Card className="max-w-3xl"><CardContent className="pt-6"><DriverForm driverId={null} /></CardContent></Card>
    </>
  );
}
