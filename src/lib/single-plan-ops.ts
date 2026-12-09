import { createHash } from "node:crypto";

/** Fields compared on a scheduled public-record check. Missing values are not changes. */
export const MONITOR_FIELDS = [
  ["registrationStatus", "USDOT registration status"],
  ["operatingAuthorityStatus", "Operating authority"],
  ["mcs150Date", "MCS-150 date"],
  ["legalName", "Legal name"],
  ["dbaName", "DBA name"],
  ["powerUnits", "Power units"],
  ["drivers", "Drivers on the public record"],
  ["safetyRating", "Public safety rating"],
  ["insuranceBipd", "Insurance on file (BIPD)"],
] as const;

export type MonitorField = (typeof MONITOR_FIELDS)[number][0];

export interface MonitorSnapshot {
  registrationStatus: string | null;
  operatingAuthorityStatus: string | null;
  mcs150Date: string | null;
  legalName: string | null;
  dbaName: string | null;
  powerUnits: number | null;
  drivers: number | null;
  safetyRating: string | null;
  insuranceBipd: string | null;
}

export interface MonitorChange {
  field: MonitorField;
  label: string;
  previous: string | null;
  current: string | null;
}

export function diffMonitor(previous: MonitorSnapshot | null, next: MonitorSnapshot): MonitorChange[] {
  if (!previous) return [];
  const changes: MonitorChange[] = [];
  for (const [field, label] of MONITOR_FIELDS) {
    const cur = next[field];
    const prev = previous[field];
    if (cur === null || cur === prev) continue;
    changes.push({ field, label, previous: prev === null ? null : String(prev), current: String(cur) });
  }
  return changes;
}

export interface PublicInspectionRow {
  sourceId: string;
  inspectedOn: string | null;
  reportState: string | null;
  location: string | null;
  level: string | null;
  violationCount: number | null;
  outOfService: boolean | null;
}

export interface PublicCrashRow {
  sourceId: string;
  crashDate: string | null;
  reportState: string | null;
  location: string | null;
  classification: string | null;
  fatalities: number | null;
  injuries: number | null;
  towAway: boolean | null;
}

function str(row: Record<string, unknown>, key: string): string | null {
  const v = row[key];
  if (v === null || v === undefined || v === "") return null;
  return String(v).slice(0, 300);
}

function num(row: Record<string, unknown>, key: string): number | null {
  const v = row[key];
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function day(value: string | null): string | null {
  if (!value) return null;
  const m = value.match(/^(\d{4})(\d{2})(\d{2})$/) ?? value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function flag(row: Record<string, unknown>, key: string): boolean | null {
  const v = str(row, key);
  if (!v) return null;
  if (v === "Y" || v === "true" || v === "1") return true;
  if (v === "N" || v === "false" || v === "0") return false;
  return null;
}

/** Maps one FMCSA Vehicle Inspection File row. Does not invent violations. */
export function mapInspection(row: Record<string, unknown>): PublicInspectionRow | null {
  const sourceId = str(row, "inspection_id");
  if (!sourceId) return null;
  const oos = num(row, "oos_total");
  return {
    sourceId,
    inspectedOn: day(str(row, "insp_date")),
    reportState: str(row, "report_state"),
    location: str(row, "location") ?? str(row, "location_desc"),
    level: str(row, "insp_level_id"),
    violationCount: num(row, "viol_total"),
    outOfService: oos === null ? null : oos > 0,
  };
}

/** Maps one FMCSA Crash File row. Classification is the published recordable flag, not fault. */
export function mapCrash(row: Record<string, unknown>): PublicCrashRow | null {
  const sourceId = str(row, "crash_id");
  if (!sourceId) return null;
  const federal = flag(row, "federal_recordable");
  const city = str(row, "city");
  const state = str(row, "state");
  const location = [str(row, "location"), [city, state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || null;
  return {
    sourceId,
    crashDate: day(str(row, "report_date")),
    reportState: str(row, "report_state"),
    location,
    classification: federal === null ? null : federal ? "Listed as federally recordable in the FMCSA crash file" : "Listed in the FMCSA crash file",
    fatalities: num(row, "fatalities"),
    injuries: num(row, "injuries"),
    towAway: flag(row, "tow_away"),
  };
}

export function contentHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/**
 * Next Clearinghouse query date. Returns null unless a reviewer has marked the
 * deadline rule validated. The 12-month step is used only in that case, and
 * pre-employment queries have no recurring date.
 */
export function nextClearinghouseDue(kind: string, completedOn: Date | null, validated: boolean): Date | null {
  if (!validated || !completedOn || kind !== "ANNUAL") return null;
  const due = new Date(completedOn.getTime());
  due.setUTCFullYear(due.getUTCFullYear() + 1);
  return due;
}

export interface InboundDecision {
  accept: boolean;
  reason?: string;
}

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export function decideInbound(input: {
  senderAllowed: boolean;
  attachmentCount: number;
  oversized: boolean;
  duplicateMessage: boolean;
}): InboundDecision {
  if (input.duplicateMessage) return { accept: false, reason: "duplicate_message" };
  if (!input.senderAllowed) return { accept: false, reason: "sender_not_allowed" };
  if (input.attachmentCount === 0) return { accept: false, reason: "no_attachments" };
  if (input.attachmentCount > MAX_ATTACHMENTS) return { accept: false, reason: "too_many_attachments" };
  if (input.oversized) return { accept: false, reason: "attachment_too_large" };
  return { accept: true };
}

export const INBOUND_LIMITS = { maxAttachments: MAX_ATTACHMENTS, maxBytes: MAX_ATTACHMENT_BYTES };

export function localPartFromSlug(slug: string): string {
  const clean = slug.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
  return clean || "company";
}

export interface ReportLine { heading: string; lines: string[] }

export function reportText(title: string, sections: ReportLine[]): string[] {
  const out = [title, "This is an organizational summary of records in your account. It is not a government certificate or a safety rating.", ""];
  for (const s of sections) {
    out.push(s.heading);
    out.push(...(s.lines.length ? s.lines : ["None on file."]));
    out.push("");
  }
  return out;
}

/** A small text-only PDF. No external library. */
export function textPdf(lines: string[]): Buffer {
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += 48) pages.push(lines.slice(i, i + 48));
  if (!pages.length) pages.push([""]);
  const objects: string[] = [];
  const kids: string[] = [];
  let id = 1;
  const fontId = id++;
  objects[fontId] = `${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`;
  const pageIds: number[] = [];
  const contentIds: number[] = [];
  pages.forEach(() => {
    pageIds.push(id++);
    contentIds.push(id++);
  });
  const pagesId = id++;
  const catalogId = id++;
  pageIds.forEach((pid, i) => {
    const cid = contentIds[i]!;
    const body = pages[i]!.map((line, n) => {
      const safe = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").slice(0, 110);
      return `BT /F1 10 Tf 48 ${760 - n * 14} Td (${safe}) Tj ET`;
    }).join("\n");
    objects[cid] = `${cid} 0 obj << /Length ${body.length} >> stream\n${body}\nendstream endobj`;
    objects[pid] = `${pid} 0 obj << /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${cid} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >> endobj`;
    kids.push(`${pid} 0 R`);
  });
  objects[pagesId] = `${pagesId} 0 obj << /Type /Pages /Count ${pageIds.length} /Kids [${kids.join(" ")}] >> endobj`;
  objects[catalogId] = `${catalogId} 0 obj << /Type /Catalog /Pages ${pagesId} 0 R >> endobj`;
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n <= catalogId; n++) {
    offsets[n] = pdf.length;
    pdf += objects[n] + "\n";
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${catalogId + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= catalogId; n++) pdf += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${catalogId + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

/** Stored (uncompressed) zip of named files. */
export function storedZip(files: { name: string; body: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name.replace(/\\/g, "/").slice(0, 180), "utf8");
    const crc = crc32(file.body);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.body.length, 18);
    local.writeUInt32LE(file.body.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, file.body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(file.body.length, 20);
    cen.writeUInt32LE(file.body.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += local.length + name.length + file.body.length;
  }
  const centralStart = offset;
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(centralStart, 16);
  return Buffer.concat([...parts, centralBuf, end]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export const CLEARINGHOUSE_URL = "https://clearinghouse.fmcsa.dot.gov/";
export const INSPECTION_DATASET = "fx4q-ay7w";
export const CRASH_DATASET = "aayw-vxb3";

export const ONBOARDING_STEPS = [
  "Employment application received",
  "Driver qualification documents",
  "License document",
  "Medical certificate",
  "Motor vehicle record",
  "Clearinghouse query record",
  "Drug testing record, if you use a testing program",
  "Training record",
] as const;
