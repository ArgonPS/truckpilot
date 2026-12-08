/** Allowed upload types, detected from the file's first bytes (never trusted from the name or browser). */
export type AllowedType = { mime: string; ext: string; previewable: "pdf" | "image" | null };

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ACCEPT_ATTRIBUTE = "application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.webp,.heic,.heif";

export function sniffFileType(buf: Uint8Array): AllowedType | null {
  const at = (i: number, bytes: number[]) => bytes.every((b, j) => buf[i + j] === b);
  const ascii = (i: number, s: string) => at(i, [...s].map((c) => c.charCodeAt(0)));
  if (ascii(0, "%PDF-")) return { mime: "application/pdf", ext: "pdf", previewable: "pdf" };
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png", previewable: "image" };
  if (at(0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg", previewable: "image" };
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return { mime: "image/webp", ext: "webp", previewable: "image" };
  if (ascii(4, "ftyp")) {
    const brand = String.fromCharCode(...buf.slice(8, 12));
    if (["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(brand)) return { mime: "image/heic", ext: "heic", previewable: null };
  }
  return null;
}

/** Keeps a display-safe file name (no paths, control characters or quotes). */
export function safeFileName(name: string, ext: string): string {
  const base = name.split(/[\\/]/).pop() ?? "document";
  const cleaned = base.replace(/[^\w.\- ()]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "document";
  return cleaned.toLowerCase().endsWith(`.${ext}`) || (ext === "jpg" && /\.jpe?g$/i.test(cleaned)) ? cleaned : `${cleaned}.${ext}`;
}

export const DOCUMENT_CATEGORY_LABELS: Record<string, string> = {
  CDL: "Driver's license / CDL", MEDICAL_CERTIFICATE: "Medical certificate", DRIVER_QUALIFICATION: "Driver qualification",
  VEHICLE_REGISTRATION: "Vehicle registration", INSURANCE: "Insurance", INSPECTION_REPORT: "Inspection report",
  MAINTENANCE_RECORD: "Maintenance record", OPERATING_AUTHORITY: "Operating authority / USDOT", TAX_REGISTRATION: "Tax and registration (IFTA, UCR, 2290)",
  SAFETY_AUDIT: "Safety audit", TRAINING_CERTIFICATE: "Training certificate", GENERAL: "Other",
};
