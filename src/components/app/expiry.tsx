import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

/** Date with a soft status: expired, within 30 days, or fine. Purely informational. */
export function Expiry({ date, now = new Date() }: { date: Date | null | undefined; now?: Date }) {
  if (!date) return <span className="text-muted-foreground">—</span>;
  const days = Math.round((new Date(date).getTime() - new Date(now.toISOString().slice(0, 10)).getTime()) / 86_400_000);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {formatDate(date)}
      {days < 0 ? <Badge variant="destructive">Expired</Badge> : days <= 30 ? <Badge variant="warning">{days === 0 ? "Today" : `${days}d`}</Badge> : null}
    </span>
  );
}
