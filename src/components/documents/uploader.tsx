"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloudIcon, FileIcon, XIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { ACCEPT_ATTRIBUTE, DOCUMENT_CATEGORY_LABELS, MAX_UPLOAD_BYTES } from "@/lib/file-types";
import { cn } from "@/lib/utils";

export type Option = { id: string; label: string };

export interface UploaderProps {
  drivers?: Option[];
  vehicles?: Option[];
  /** Fixed associations (hidden fields) e.g. when uploading from a driver page or a task. */
  fixed?: { driverId?: string; vehicleId?: string; taskId?: string; documentId?: string; dqItemKey?: string; category?: string; title?: string };
  /** Compact mode: just the drop zone (new version, task evidence). */
  compact?: boolean;
  label?: string;
  onUploaded?: (documentId: string) => void;
}

type Item = { file: File; progress: number; state: "queued" | "uploading" | "done" | "error"; message?: string };

const fmtSize = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Drag-and-drop uploader. Files go to /api/documents/upload one at a time with progress; the server checks type, size and scans. */
export function DocumentUploader({ drivers = [], vehicles = [], fixed = {}, compact = false, label, onUploaded }: UploaderProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [category, setCategory] = useState(fixed.category ?? "GENERAL");
  const [driverId, setDriverId] = useState(fixed.driverId ?? "");
  const [vehicleId, setVehicleId] = useState(fixed.vehicleId ?? "");
  const [expiresOn, setExpiresOn] = useState("");
  const busy = items.some((i) => i.state === "uploading");

  const update = (idx: number, patch: Partial<Item>) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  function send(file: File, idx: number): Promise<void> {
    return new Promise((resolve) => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", category);
      if (fixed.title) fd.append("title", fixed.title);
      if (driverId) fd.append("driverId", driverId);
      if (vehicleId) fd.append("vehicleId", vehicleId);
      if (expiresOn) fd.append("expiresOn", expiresOn);
      for (const k of ["taskId", "documentId", "dqItemKey"] as const) if (fixed[k]) fd.append(k, fixed[k]!);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/documents/upload");
      xhr.upload.onprogress = (e) => e.lengthComputable && update(idx, { progress: Math.round((e.loaded / e.total) * 100) });
      xhr.onload = () => {
        let body: { documentId?: string; scanStatus?: string; error?: { message?: string } } = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status === 201) {
          const blocked = body.scanStatus === "INFECTED";
          const msg = blocked ? "Blocked by the security scan" : body.scanStatus === "CLEAN" ? "Uploaded" : "Uploaded, security scan in progress";
          update(idx, { state: blocked ? "error" : "done", progress: 100, message: msg });
          if (blocked) toast.error(`${file.name}: the security scan flagged this file, so it was not stored for download.`);
          if (body.documentId) onUploaded?.(body.documentId);
        } else {
          update(idx, { state: "error", message: body.error?.message ?? "Upload failed" });
        }
        resolve();
      };
      xhr.onerror = () => {
        update(idx, { state: "error", message: "Network error. Try again." });
        resolve();
      };
      update(idx, { state: "uploading" });
      xhr.send(fd);
    });
  }

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(fixed.documentId ? [list[0]] : list);
    const start = items.length;
    const next: Item[] = files.map((file) =>
      file.size > MAX_UPLOAD_BYTES ? { file, progress: 0, state: "error", message: "Larger than 25 MB" } : { file, progress: 0, state: "queued" },
    );
    setItems((prev) => [...prev, ...next]);
    for (let i = 0; i < next.length; i++) if (next[i].state === "queued") await send(next[i].file, start + i);
    router.refresh();
  }

  return (
    <div className="grid gap-3" data-testid="document-uploader">
      {!compact && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1.5">
            <Label htmlFor="up-category">Category</Label>
            <NativeSelect id="up-category" value={category} onChange={(e) => setCategory(e.target.value)} disabled={!!fixed.category}>
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </div>
          {drivers.length > 0 && !fixed.driverId && (
            <div className="grid gap-1.5">
              <Label htmlFor="up-driver">Driver (optional)</Label>
              <NativeSelect id="up-driver" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">None</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </NativeSelect>
            </div>
          )}
          {vehicles.length > 0 && !fixed.vehicleId && (
            <div className="grid gap-1.5">
              <Label htmlFor="up-vehicle">Vehicle (optional)</Label>
              <NativeSelect id="up-vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">None</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </NativeSelect>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="up-expires">Expiration date (optional)</Label>
            <Input id="up-expires" type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
          </div>
        </div>
      )}
      <div
        role="button"
        tabIndex={0}
        aria-label={label ?? "Upload documents"}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), inputRef.current?.click())}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-card text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          compact ? "p-4" : "p-8",
          drag ? "border-accent bg-accent-soft" : "border-border hover:border-accent/60",
        )}
      >
        <UploadCloudIcon className="size-7 text-accent" aria-hidden />
        <p className="text-sm font-medium">{label ?? "Drag files here or click to choose"}</p>
        <p className="text-xs text-muted-foreground">PDF, JPEG, PNG, WebP or HEIC, up to 25 MB. Files are stored privately and scanned for malware.</p>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={ACCEPT_ATTRIBUTE}
          multiple={!fixed.documentId}
          data-testid="file-input"
          onChange={(e) => {
            void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {items.length > 0 && (
        <ul className="grid gap-2" aria-live="polite">
          {items.map((it, i) => (
            <li key={i} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm">
              {it.state === "uploading" ? <Loader2Icon className="size-4 shrink-0 animate-spin text-accent" /> : <FileIcon className="size-4 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1 truncate">{it.file.name} <span className="text-muted-foreground">· {fmtSize(it.file.size)}</span></span>
              {it.state === "uploading" && <span className="w-24 shrink-0"><span className="block h-1.5 rounded-full bg-muted"><span className="block h-1.5 rounded-full bg-accent" style={{ width: `${it.progress}%` }} /></span></span>}
              {it.message && <span className={cn("shrink-0 text-xs", it.state === "error" ? "text-destructive" : "text-success")}>{it.message}</span>}
            </li>
          ))}
          {!busy && (
            <li>
              <Button type="button" variant="ghost" size="sm" onClick={() => setItems([])}><XIcon /> Clear list</Button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
