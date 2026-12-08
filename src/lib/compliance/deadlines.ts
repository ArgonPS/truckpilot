import { addPeriod, asDate, endOfMonth, isoDate, type Period } from "./dates";
import type { Facts } from "./conditions";

/**
 * Declarative deadline logic stored on each rule version. The engine never invents dates: when a date
 * a rule depends on is missing, the result is "missing" and the customer is asked for it.
 */
export type DeadlineLogic =
  | { type: "none" }
  | { type: "anchor_field"; field: string }
  | { type: "anchor_offset"; field: string; offset: Period }
  | { type: "relative_to_start"; field: string; offset: Period }
  | { type: "annual_fixed"; month: number; day: number; needsAnnualConfirmation?: boolean }
  | { type: "quarterly_following_month_end" }
  | { type: "usdot_digit_schedule" };

export type DeadlineResult =
  | { kind: "once" }
  | { kind: "due"; dueOn: Date; periodKey: string; note?: string }
  | { kind: "missing"; field: string };

export const ANCHOR_TYPES = new Set(["anchor_field", "anchor_offset", "relative_to_start"]);

export function computeDeadline(logic: DeadlineLogic | null | undefined, facts: Facts, today: Date): DeadlineResult {
  if (!logic || logic.type === "none") return { kind: "once" };
  switch (logic.type) {
    case "anchor_field": {
      const d = asDate(facts[logic.field]);
      return d ? { kind: "due", dueOn: d, periodKey: isoDate(d) } : { kind: "missing", field: logic.field };
    }
    case "anchor_offset":
    case "relative_to_start": {
      const d = asDate(facts[logic.field]);
      if (!d) return { kind: "missing", field: logic.field };
      const due = addPeriod(d, logic.offset);
      return { kind: "due", dueOn: due, periodKey: isoDate(due) };
    }
    case "annual_fixed": {
      const y = today.getUTCFullYear();
      const month0 = Math.min(Math.max(logic.month, 1), 12) - 1;
      const thisYear = new Date(Date.UTC(y, month0, Math.min(logic.day, endOfMonth(y, month0).getUTCDate())));
      const due = thisYear >= today ? thisYear : new Date(Date.UTC(y + 1, month0, Math.min(logic.day, endOfMonth(y + 1, month0).getUTCDate())));
      return { kind: "due", dueOn: due, periodKey: String(due.getUTCFullYear()), note: logic.needsAnnualConfirmation ? "Confirm this year's date and amount with the official program before relying on it." : undefined };
    }
    case "quarterly_following_month_end": {
      // Quarter ends Mar/Jun/Sep/Dec → due at the end of the following month.
      const y = today.getUTCFullYear();
      const candidates = [
        { due: endOfMonth(y, 0), key: `${y - 1}-Q4` },
        { due: endOfMonth(y, 3), key: `${y}-Q1` },
        { due: endOfMonth(y, 6), key: `${y}-Q2` },
        { due: endOfMonth(y, 9), key: `${y}-Q3` },
        { due: endOfMonth(y + 1, 0), key: `${y}-Q4` },
      ];
      const next = candidates.find((c) => c.due >= today)!;
      return { kind: "due", dueOn: next.due, periodKey: next.key };
    }
    case "usdot_digit_schedule": {
      const usdot = typeof facts["profile.usdotNumber"] === "string" ? (facts["profile.usdotNumber"] as string) : null;
      if (!usdot || !/^\d+$/.test(usdot)) return { kind: "missing", field: "profile.usdotNumber" };
      const last = Number(usdot[usdot.length - 1]);
      const nextToLast = usdot.length > 1 ? Number(usdot[usdot.length - 2]) : 0;
      const month0 = last === 0 ? 9 : last - 1; // 1→Jan … 9→Sep, 0→Oct
      const wantOdd = nextToLast % 2 === 1;
      let y = today.getUTCFullYear();
      while ((y % 2 === 1) !== wantOdd || endOfMonth(y, month0) < today) y++;
      const due = endOfMonth(y, month0);
      return { kind: "due", dueOn: due, periodKey: isoDate(due) };
    }
  }
}

export function nextRecurrence(dueOn: Date, recurrence: { every?: Period } | null | undefined): Date | null {
  if (!recurrence?.every) return null;
  const p = recurrence.every;
  if (!p.days && !p.months && !p.years) return null;
  return addPeriod(dueOn, p);
}
