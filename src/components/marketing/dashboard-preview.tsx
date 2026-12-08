import { AlertTriangleIcon, CalendarClockIcon, CheckCircle2Icon, FileTextIcon, TruckIcon, UsersIcon } from "lucide-react";

/** Illustrative product preview with clearly fictional sample data. */
export function DashboardPreview() {
  const tasks = [
    { t: "Renew medical certificate — J. Sample", d: "Due in 12 days", tone: "warning" },
    { t: "Annual inspection — Unit 102", d: "Due in 9 days", tone: "warning" },
    { t: "Upload insurance certificate", d: "Awaiting document", tone: "accent" },
    { t: "Company information confirmed", d: "Completed", tone: "success" },
  ] as const;
  const tone = { warning: "text-warning bg-warning-soft", accent: "text-accent bg-accent-soft", success: "text-success bg-success-soft" };
  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-primary/10">
        <div className="flex items-center gap-1.5 border-b bg-muted px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 text-xs text-muted-foreground">Overview · Sample Carrier LLC</span>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-[1fr_1.4fr]">
          <div className="space-y-3">
            <div className="rounded-xl border p-4">
              <p className="text-xs font-medium text-muted-foreground">Checklist completion</p>
              <p className="mt-2 text-3xl font-bold text-primary">72%</p><p className="text-xs text-muted-foreground">13 of 18 tasks</p>
              <div className="mt-3 h-2 rounded-full bg-muted"><div className="h-2 w-[72%] rounded-full bg-accent" /></div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[[UsersIcon, "4", "Drivers"], [TruckIcon, "3", "Vehicles"], [FileTextIcon, "27", "Docs"]].map(([Icon, n, l]) => {
                const I = Icon as typeof UsersIcon;
                return (
                  <div key={l as string} className="rounded-lg border p-2.5">
                    <I className="mx-auto size-4 text-accent" aria-hidden />
                    <p className="mt-1 font-semibold text-primary">{n as string}</p>
                    <p className="text-[11px] text-muted-foreground">{l as string}</p>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="rounded-xl border">
            <p className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold"><CalendarClockIcon className="size-4 text-accent" /> Upcoming</p>
            <ul className="divide-y">
              {tasks.map((x) => (
                <li key={x.t} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="flex items-center gap-2 truncate">
                    {x.tone === "success" ? <CheckCircle2Icon className="size-4 shrink-0 text-success" /> : <AlertTriangleIcon className="size-4 shrink-0 text-warning" />}
                    <span className="truncate">{x.t}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone[x.tone]}`}>{x.d}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">Illustrative preview with fictional sample data.</figcaption>
    </figure>
  );
}
