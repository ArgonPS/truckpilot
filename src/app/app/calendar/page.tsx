import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listTasks } from "@/server/modules/tasks";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };

const DOT: Record<string, string> = { OVERDUE: "bg-destructive", COMPLETED: "bg-success", APPLICABILITY_UNKNOWN: "bg-warning" };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseMonth(v: unknown): { y: number; m: number } {
  const now = new Date();
  const match = typeof v === "string" ? /^(\d{4})-(\d{2})$/.exec(v) : null;
  if (match && +match[2] >= 1 && +match[2] <= 12) return { y: +match[1], m: +match[2] - 1 };
  return { y: now.getUTCFullYear(), m: now.getUTCMonth() };
}
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;

export default async function CalendarPage({ searchParams }: PageProps<"/app/calendar">) {
  const ctx = await requireOrgContext("tasks:read");
  const sp = await searchParams;
  const { y, m } = parseMonth(sp.month);
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(y, m + 1, 0));
  const tasks = (await listTasks(ctx, { view: "all", from: first, to: last })).filter((t) => t.dueOn);
  const byDay = new Map<number, typeof tasks>();
  for (const t of tasks) {
    const d = t.dueOn!.getUTCDate();
    byDay.set(d, [...(byDay.get(d) ?? []), t]);
  }
  const lead = first.getUTCDay();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: last.getUTCDate() }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const today = new Date();
  const isToday = (d: number) => today.getUTCFullYear() === y && today.getUTCMonth() === m && today.getUTCDate() === d;
  const prev = m === 0 ? key(y - 1, 11) : key(y, m - 1);
  const next = m === 11 ? key(y + 1, 0) : key(y, m + 1);
  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <PageHeader
        title="Compliance calendar"
        description="Every dated task, renewal and reminder in one place."
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" asChild><Link href={`/app/calendar?month=${prev}`} aria-label="Previous month"><ChevronLeftIcon /></Link></Button>
            <Button variant="outline" asChild><Link href="/app/calendar">Today</Link></Button>
            <Button variant="outline" size="icon" asChild><Link href={`/app/calendar?month=${next}`} aria-label="Next month"><ChevronRightIcon /></Link></Button>
          </div>
        }
      />
      <h2 className="mb-3 text-lg font-semibold" data-testid="calendar-month">{title}</h2>

      {/* Month grid (tablet and up) */}
      <Card className="hidden overflow-hidden md:block">
        <div className="grid grid-cols-7 border-b bg-muted/50 text-center text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7" data-testid="calendar-grid">
          {cells.map((d, i) => (
            <div key={i} className={cn("min-h-28 border-r border-b p-1.5 text-xs [&:nth-child(7n)]:border-r-0", !d && "bg-muted/30")}>
              {d && (
                <>
                  <span className={cn("inline-flex size-6 items-center justify-center rounded-full", isToday(d) && "bg-accent font-semibold text-accent-foreground")}>{d}</span>
                  <ul className="mt-1 grid gap-1">
                    {(byDay.get(d) ?? []).slice(0, 3).map((t) => (
                      <li key={t.id}>
                        <Link href={`/app/compliance/${t.id}`} className={cn("flex items-center gap-1 truncate rounded px-1 py-0.5 hover:bg-muted", t.status === "COMPLETED" && "text-muted-foreground line-through")} title={t.title}>
                          <span className={cn("size-1.5 shrink-0 rounded-full", DOT[t.status] ?? "bg-accent")} aria-hidden />
                          <span className="truncate">{t.title}</span>
                        </Link>
                      </li>
                    ))}
                    {(byDay.get(d)?.length ?? 0) > 3 && <li className="px-1 text-muted-foreground">+{byDay.get(d)!.length - 3} more</li>}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Agenda (phones, and a full list below the grid) */}
      <Card className="mt-0 md:mt-4" data-testid="calendar-agenda">
        {tasks.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">Nothing scheduled in {title}.</p>
        ) : (
          <ul className="divide-y">
            {[...byDay.entries()].sort(([a], [b]) => a - b).map(([d, list]) => (
              <li key={d} className="flex gap-4 px-5 py-3">
                <div className={cn("w-12 shrink-0 text-center", isToday(d) && "text-accent")}>
                  <p className="text-xs text-muted-foreground">{WEEKDAYS[new Date(Date.UTC(y, m, d)).getUTCDay()]}</p>
                  <p className="text-xl font-bold">{d}</p>
                </div>
                <ul className="grid min-w-0 flex-1 gap-2">
                  {list.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <Link href={`/app/compliance/${t.id}`} className="min-w-0 truncate font-medium hover:underline">{t.title}</Link>
                      <Badge variant={TASK_STATUS_VARIANT[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
