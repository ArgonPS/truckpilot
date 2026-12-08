"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function AdminNav({ items }: { items: { href: string; label: string; available: boolean }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Staff console" className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map((i) => {
        const active = i.href === "/admin" ? pathname === "/admin" : pathname.startsWith(i.href);
        return i.available ? (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
            className={cn("rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap", active ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-muted")}>
            {i.label}
          </Link>
        ) : (
          <span key={i.href} aria-disabled className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap text-muted-foreground/70">
            {i.label}<span className="rounded bg-muted px-1.5 text-[10px] uppercase">Soon</span>
          </span>
        );
      })}
    </nav>
  );
}
