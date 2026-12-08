"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/app/settings", label: "Company" },
  { href: "/app/settings/compliance", label: "Operation details" },
  { href: "/app/settings/notifications", label: "Notifications" },
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/security", label: "Security" },
  { href: "/app/settings/data", label: "Data & privacy" },
];

export function SettingsTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap", active ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
