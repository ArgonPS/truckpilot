import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { fleetOptions } from "@/server/modules/options";
import { PageHeader } from "@/components/app/page-header";
import { NewTaskForm } from "@/components/tasks/task-forms";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add task" };

export default async function NewTaskPage() {
  const ctx = await requireOrgContext("tasks:write");
  const { drivers, vehicles } = await fleetOptions(ctx);
  return (
    <>
      <Link href="/app/compliance" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Compliance Center</Link>
      <PageHeader title="Add a task" description="Track anything else you need to stay on top of. Repeating tasks schedule the next one when you complete this one." />
      <Card className="max-w-3xl"><CardContent className="pt-6"><NewTaskForm drivers={drivers} vehicles={vehicles} /></CardContent></Card>
    </>
  );
}
