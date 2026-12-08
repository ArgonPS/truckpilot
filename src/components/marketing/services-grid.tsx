import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/lib/format";

export interface ServiceCard {
  slug: string; name: string; summary: string; priceCents: number; availability: "AVAILABLE" | "COMING_SOON" | "DISABLED"; governmentFeeNote: string | null;
}

export function ServicesGrid({ services, limit }: { services: ServiceCard[]; limit?: number }) {
  const list = limit ? services.slice(0, limit) : services;
  if (list.length === 0) return <p className="mt-10 text-center text-muted-foreground">No services are listed right now.</p>;
  return (
    <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {list.map((s) => (
        <Link key={s.slug} href={`/services/${s.slug}`} className="group flex flex-col rounded-xl border bg-card p-5 transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-primary">{s.name}</h3>
            {s.availability === "COMING_SOON" && <Badge variant="secondary">Coming soon</Badge>}
          </div>
          <p className="mt-2 flex-1 text-sm text-muted-foreground">{s.summary}</p>
          <div className="mt-4 flex items-end justify-between">
            <div>
              <p className="text-lg font-bold text-primary">{formatCents(s.priceCents)}</p>
              <p className="text-xs text-muted-foreground">{s.governmentFeeNote ? "Service fee · government fees separate" : "Private service fee"}</p>
            </div>
            <ArrowRightIcon className="size-4 text-accent transition-transform group-hover:translate-x-0.5" aria-hidden />
          </div>
        </Link>
      ))}
    </div>
  );
}
