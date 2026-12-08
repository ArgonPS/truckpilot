import Link from "next/link";
import { ShieldIcon } from "lucide-react";
import { requireStaff } from "@/server/auth/session";
import { adminNavigation } from "@/config/admin-navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { LogoMark } from "@/components/logo";

export const metadata = { title: { default: "Staff console", template: "%s | Staff console" } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  const items = adminNavigation.filter((i) => staff.permissions.has(i.permission));
  return (
    <div className="min-h-screen bg-muted/50">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <LogoMark className="size-7" />
          <span className="font-semibold">Staff console</span>
          <span className="flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning"><ShieldIcon className="size-3" /> Actions are audited</span>
          <span className="ml-auto text-sm text-muted-foreground">{staff.name} · {staff.platformRole.replace(/_/g, " ").toLowerCase()}</span>
          <Link href="/app" className="text-sm text-accent hover:underline">Customer app</Link>
        </div>
      </header>
      <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        <aside className="lg:w-52 lg:shrink-0"><AdminNav items={items} /></aside>
        <main id="main" className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
