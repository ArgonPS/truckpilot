/** Date-only helpers. All compliance dates are calendar dates stored at UTC midnight. */
export type Period = { days?: number; months?: number; years?: number };

export function dateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
export function isoDate(d: Date): string {
  return dateOnly(d).toISOString().slice(0, 10);
}
export function parseIsoDate(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || isoDate(d) !== s ? null : d;
}
export function endOfMonth(year: number, monthIndex0: number): Date {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0));
}
/** Adds a period; month/year steps clamp to the last day of the target month (Jan 31 + 1 month = Feb 28/29). */
export function addPeriod(d: Date, p: Period): Date {
  const base = dateOnly(d);
  let y = base.getUTCFullYear() + (p.years ?? 0);
  let m = base.getUTCMonth() + (p.months ?? 0);
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  const day = Math.min(base.getUTCDate(), endOfMonth(y, m).getUTCDate());
  const out = new Date(Date.UTC(y, m, day));
  return p.days ? new Date(out.getTime() + p.days * 86_400_000) : out;
}
export function daysBetween(from: Date, to: Date): number {
  return Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / 86_400_000);
}
/** "Today" in an IANA time zone, as a date-only value. */
export function todayIn(timeZone: string, now = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    return parseIsoDate(parts) ?? dateOnly(now);
  } catch {
    return dateOnly(now);
  }
}
export function asDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : dateOnly(v);
  if (typeof v === "string") return parseIsoDate(v.slice(0, 10));
  return null;
}
