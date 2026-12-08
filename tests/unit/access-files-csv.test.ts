import { describe, expect, it } from "vitest";
import { computeAccess, type SubscriptionLike } from "@/lib/access";
import { safeFileName, sniffFileType } from "@/lib/file-types";
import { toCsv } from "@/lib/csv";
import { dueOffsetsMatch } from "@/server/modules/reminders";

const rules = { pastDueGraceDays: 7, periodEndGraceDays: 3, readOnlyRetentionDays: 90 };
const now = new Date("2026-12-08T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const sub = (p: Partial<SubscriptionLike>): SubscriptionLike => ({ status: "ACTIVE", activatedAt: days(-40), currentPeriodEnd: days(20), lastPaymentFailedAt: null, canceledAt: null, updatedAt: days(-1), ...p });

describe("subscription access", () => {
  it("grants write access only to paid, current subscriptions", () => {
    expect(computeAccess(sub({}), null, rules, now)).toMatchObject({ canWrite: true, reason: "active" });
    expect(computeAccess(null, null, rules, now)).toMatchObject({ canWrite: false, reason: "no_subscription" });
  });
  it("keeps access during the past-due grace period, counted from the first failure, then goes read-only", () => {
    const inGrace = computeAccess(sub({ status: "PAST_DUE", lastPaymentFailedAt: days(-3) }), null, rules, now);
    expect(inGrace).toMatchObject({ canWrite: true, reason: "past_due_grace" });
    expect(inGrace.graceEndsAt!.toISOString()).toBe(days(4).toISOString());
    expect(computeAccess(sub({ status: "PAST_DUE", lastPaymentFailedAt: days(-8) }), null, rules, now)).toMatchObject({ canWrite: false, reason: "past_due_expired" });
  });
  it("prevents indefinite access when a renewal never arrives", () => {
    expect(computeAccess(sub({ currentPeriodEnd: days(-2) }), null, rules, now).canWrite).toBe(true);
    expect(computeAccess(sub({ currentPeriodEnd: days(-4) }), null, rules, now)).toMatchObject({ canWrite: false, reason: "period_lapsed" });
  });
  it("gives canceled customers read-only access with a retention date", () => {
    const a = computeAccess(null, sub({ status: "CANCELED", canceledAt: days(-10) }), rules, now);
    expect(a).toMatchObject({ canWrite: false, reason: "canceled" });
    expect(a.retentionEndsAt!.toISOString()).toBe(days(80).toISOString());
    expect(computeAccess(null, sub({ status: "UNPAID" }), rules, now).reason).toBe("unpaid");
    // never paid → no retention promise
    expect(computeAccess(null, sub({ status: "CANCELED", activatedAt: null }), rules, now).reason).toBe("no_subscription");
  });
});

describe("file type detection", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  const ascii = (s: string) => new Uint8Array([...[...s].map((c) => c.charCodeAt(0)), ...new Array(16).fill(0)]);
  it("detects allowed types from content, not names", () => {
    expect(sniffFileType(ascii("%PDF-1.7"))?.mime).toBe("application/pdf");
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe("image/png");
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(sniffFileType(ascii("RIFF\0\0\0\0WEBPVP8 "))?.mime).toBe("image/webp");
    expect(sniffFileType(ascii("\0\0\0\x18ftypheic"))?.mime).toBe("image/heic");
  });
  it("rejects executables, HTML, SVG and scripts", () => {
    expect(sniffFileType(ascii("MZ\x90\0"))).toBeNull();
    expect(sniffFileType(ascii("<html><script>"))).toBeNull();
    expect(sniffFileType(ascii("<svg xmlns="))).toBeNull();
    expect(sniffFileType(ascii("#!/bin/sh"))).toBeNull();
  });
  it("sanitizes file names", () => {
    expect(safeFileName("../../etc/passwd", "pdf")).toBe("passwd.pdf");
    expect(safeFileName('a"b<c>.pdf', "pdf")).toBe("a_b_c_.pdf");
    expect(safeFileName("photo.JPEG", "jpg")).toBe("photo.JPEG");
  });
});

describe("CSV export", () => {
  it("quotes values and neutralizes spreadsheet formulas", () => {
    expect(toCsv([["a,b", 'say "hi"', null, new Date("2026-12-08T00:00:00Z")], ["=HYPERLINK(1)", "+1", "-2", "@x"]]))
      .toBe('"a,b","say ""hi""",,2026-12-08\r\n\'=HYPERLINK(1),\'+1,\'-2,\'@x\r\n');
  });
});

describe("reminder schedule", () => {
  const record = { daysBefore: [60, 30, 14, 7, 1, 0], daysAfter: [1, 7, 30] };
  it("matches configured offsets before and after the due date", () => {
    expect(dueOffsetsMatch(30, null, record)).toBe(true);
    expect(dueOffsetsMatch(29, null, record)).toBe(false);
    expect(dueOffsetsMatch(0, null, record)).toBe(true);
    expect(dueOffsetsMatch(-7, null, record)).toBe(true);
    expect(dueOffsetsMatch(-8, null, record)).toBe(false);
  });
  it("uses a rule's own schedule when set (negative = days after)", () => {
    expect(dueOffsetsMatch(90, [90, 30, -1], record)).toBe(true);
    expect(dueOffsetsMatch(-1, [90, 30, -1], record)).toBe(true);
    expect(dueOffsetsMatch(60, [90, 30, -1], record)).toBe(false);
  });
});
