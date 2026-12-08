import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheckIcon, InfoIcon, PlusIcon, SearchIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listTasks, type TaskFilters } from "@/server/modules/tasks";
import { getEntitlements } from "@/server/modules/billing";
import { db } from "@/server/db/client";
import { computeReadiness } from "@/lib/readiness";
import { formatDate } from "@/lib/format";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import { PageHeader } from "@/components/app/page-header";
import { SOURCE_LABEL } from "@/components/tasks/task-list";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Compliance Center" };

const VIEWS = [
  { key: "open", label: "Open" },
  { key: "overdue", label: "Overdue" },
  { key: "upcoming", label: "Next 30 days" },
  { key: "unknown", label: "Needs your confirmation" },
  { key: "completed", label: "Completed" },
] as const;

export default async function CompliancePage({ searchParams }: PageProps<"/app/compliance">) {
  const ctx = await requireOrgContext("tasks:read");
  const sp = await searchParams;
  const view = (VIEWS.find((v) => v.key === sp.view)?.key ?? "open") as NonNullable<TaskFilters["view"]>;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : undefined;
  const source = sp.source === "rule" || sp.source === "record" || sp.source === "custom" ? sp.source : undefined;
  const [tasks, all, ent, activeRules] = await Promise.all([
    listTasks(ctx, { view, q, source }),
    listTasks(ctx, { view: "all" }),
    getEntitlements(ctx.organizationId),
    db.complianceRule.count({ where: { isActive: true, currentVersion: { reviewStatus: "APPROVED" } } }),
  ]);
  const readiness = computeReadiness(all.map((t) => t.status));
  const counts = { overdue: all.filter((t) => t.status === "OVERDUE").length, unknown: all.filter((t) => t.status === "APPLICABILITY_UNKNOWN").length };
  const canAdd = ctx.permissions.has("tasks:write") && ent.access.canWrite && ent.features.has("feature.checklist");
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { view, q, source, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "view" && v === "open")) p.set(k, v);
    const s = p.toString();
    return s ? `/app/compliance?${s}` : "/app/compliance";
  };

  return (
    <>
      <PageHeader
        title="Compliance Center"
        description="Your tasks, deadlines and the evidence behind them."
        actions={canAdd && <Button variant="accent" asChild><Link href="/app/compliance/new"><PlusIcon /> Add task</Link></Button>}
      />
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <Card><CardContent className="pt-5">
          <p className="text-sm text-muted-foreground">Checklist completion</p>
          <p className="text-2xl font-bold text-primary">{readiness.percent === null ? "—" : `${readiness.percent}%`}</p>
          <p className="text-xs text-muted-foreground">{readiness.completed} of {readiness.applicable} tasks complete. Organizational readiness only, not verified regulatory compliance.</p>
        </CardContent></Card>
        <Card><CardContent className="pt-5">
          <p className="text-sm text-muted-foreground">Overdue</p>
          <p className={cn("text-2xl font-bold", counts.overdue ? "text-destructive" : "text-primary")}>{counts.overdue}</p>
          <p className="text-xs text-muted-foreground">Past the due date you or your records set.</p>
        </CardContent></Card>
        <Card><CardContent className="pt-5">
          <p className="text-sm text-muted-foreground">Needs your confirmation</p>
          <p className="text-2xl font-bold text-primary">{counts.unknown}</p>
          <p className="text-xs text-muted-foreground">We don&apos;t have enough information to tell if these apply. <Link href="/app/settings/compliance" className="underline">Update your operation details</Link>.</p>
        </CardContent></Card>
      </div>
      {activeRules === 0 && (
        <p className="mb-4 flex gap-2 rounded-xl border border-accent/30 bg-accent-soft p-4 text-sm" data-testid="rules-pending-notice">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-accent" />
          <span>Regulatory checklist items are being reviewed by qualified compliance professionals and aren&apos;t switched on yet. Until then, your list holds reminders built from the dates in your own records (licenses, medical cards, registrations, inspections, insurance, documents) and tasks you add. Nothing here is a finding that you are out of compliance.</span>
        </p>
      )}

      <nav aria-label="Task views" className="mb-3 flex gap-1 overflow-x-auto border-b">
        {VIEWS.map((v) => (
          <Link key={v.key} href={qs({ view: v.key })} aria-current={view === v.key ? "page" : undefined} className={cn("shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap", view === v.key ? "border-accent text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {v.label}{v.key === "overdue" && counts.overdue > 0 && <Badge variant="destructive" className="ml-1.5">{counts.overdue}</Badge>}{v.key === "unknown" && counts.unknown > 0 && <Badge variant="warning" className="ml-1.5">{counts.unknown}</Badge>}
          </Link>
        ))}
      </nav>
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search" aria-label="Filter tasks">
        <input type="hidden" name="view" value={view} />
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search tasks" aria-label="Search tasks" className="pl-8" />
        </div>
        <NativeSelect name="source" defaultValue={source ?? ""} aria-label="Source" className="sm:w-48">
          <option value="">All sources</option>
          <option value="record">From your records</option>
          <option value="custom">Tasks you added</option>
          <option value="rule">Compliance rules</option>
        </NativeSelect>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>

      {tasks.length === 0 ? (
        <EmptyState icon={ClipboardCheckIcon} title={view === "overdue" ? "Nothing overdue" : view === "completed" ? "No completed tasks yet" : "No tasks here"} description={view === "open" ? "Add drivers, vehicles and documents with dates, or add your own tasks, and they'll show up here." : undefined} />
      ) : (
        <Card>
          <ul className="divide-y" data-testid="tasks-list">
            {tasks.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link href={`/app/compliance/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link>
                  <p className="text-xs text-muted-foreground">
                    {SOURCE_LABEL[t.source]}
                    {t.rule?.category && ` · ${t.rule.category.name}`}
                    {t.driver && ` · ${t.driver.firstName} ${t.driver.lastName}`}
                    {t.vehicle && ` · ${t.vehicle.type === "TRAILER" ? "Trailer" : "Unit"} ${t.vehicle.unitNumber ?? ""}`}
                    {t.assignee && ` · ${t.assignee.name}`}
                    {t._count.documents > 0 && ` · ${t._count.documents} document${t._count.documents > 1 ? "s" : ""}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={TASK_STATUS_VARIANT[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
                  <span className="w-28 text-right text-sm text-muted-foreground">{t.dueOn ? formatDate(t.dueOn) : "No due date"}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
