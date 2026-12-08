import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { Expiry } from "@/components/app/expiry";
import { Badge } from "@/components/ui/badge";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";

type DocRow = { id: string; title: string; category: string; expiresOn: Date | null; status: string };

export function DocList({ docs, empty = "No documents yet." }: { docs: DocRow[]; empty?: string }) {
  if (docs.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0">
              <Link href={`/app/documents/${d.id}`} className="block truncate font-medium hover:underline">{d.title}</Link>
              <span className="text-xs text-muted-foreground">{DOCUMENT_CATEGORY_LABELS[d.category]}</span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {d.status === "PENDING_SCAN" && <Badge variant="warning">Scanning</Badge>}
            {d.status === "QUARANTINED" && <Badge variant="destructive">Blocked</Badge>}
            <Expiry date={d.expiresOn} />
          </span>
        </li>
      ))}
    </ul>
  );
}
