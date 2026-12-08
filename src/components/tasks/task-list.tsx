import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { TASK_STATUS_LABEL, TASK_STATUS_VARIANT } from "@/lib/task-status";
import type { ReadinessTaskStatus } from "@/lib/readiness";

export const SOURCE_LABEL: Record<string, string> = { rule: "Compliance rule", record: "Your records", custom: "Your task" };

type TaskRow = {
  id: string; title: string; status: ReadinessTaskStatus; dueOn: Date | null; source: string;
  driver?: { firstName: string; lastName: string } | null; vehicle?: { unitNumber: string | null; type: string } | null;
};

/** Compact task list used on driver, vehicle and report pages. */
export function TaskList({ tasks, empty = "No open tasks.", showSubject = false }: { tasks: TaskRow[]; empty?: string; showSubject?: boolean }) {
  if (tasks.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y" data-testid="task-list">
      {tasks.map((t) => (
        <li key={t.id} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <Link href={`/app/compliance/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link>
            <p className="text-xs text-muted-foreground">
              {SOURCE_LABEL[t.source] ?? t.source}
              {showSubject && t.driver && ` · ${t.driver.firstName} ${t.driver.lastName}`}
              {showSubject && t.vehicle && ` · ${t.vehicle.type === "TRAILER" ? "Trailer" : "Unit"} ${t.vehicle.unitNumber ?? ""}`}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-2">
            <Badge variant={TASK_STATUS_VARIANT[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
            <span className="w-24 text-right text-muted-foreground">{t.dueOn ? formatDate(t.dueOn) : "No due date"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
