"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import {
  BookOpenIcon, BuildingIcon, CalendarDaysIcon, FileTextIcon, ClipboardCheckIcon, CreditCardIcon, FolderLockIcon, HandshakeIcon, LayoutDashboardIcon,
  LifeBuoyIcon, MessageSquareIcon, BarChart3Icon, PanelLeftCloseIcon, PanelLeftOpenIcon, RadarIcon, SettingsIcon, ShieldCheckIcon, ShoppingBagIcon, TruckIcon, UsersIcon,
} from "lucide-react";
import type { AppNavIcon, AppNavItem } from "@/config/app-navigation";
import { LogoMark } from "@/components/logo";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";

const ICONS: Record<AppNavIcon, typeof UsersIcon> = {
  overview: LayoutDashboardIcon, compliance: ClipboardCheckIcon, drivers: UsersIcon, vehicles: TruckIcon, documents: FolderLockIcon,
  calendar: CalendarDaysIcon, monitoring: RadarIcon, audit: ShieldCheckIcon, academy: BookOpenIcon, services: ShoppingBagIcon,
  partners: HandshakeIcon, messages: MessageSquareIcon, billing: CreditCardIcon, settings: SettingsIcon, help: LifeBuoyIcon, reports: BarChart3Icon, templates: FileTextIcon,
};

export function SidebarNav({ items, collapsed = false, onNavigate }: { items: AppNavItem[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="App" className="flex flex-col gap-0.5 px-2">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        const content = (
          <>
            <Icon className="size-[18px] shrink-0" aria-hidden />
            {!collapsed && <span className="truncate">{item.label}</span>}
            {!collapsed && !item.available && <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase">Soon</span>}
          </>
        );
        const cls = cn(
          "flex h-9 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors",
          collapsed && "justify-center px-0",
          active ? "bg-sidebar-active text-white" : "text-sidebar-foreground/85 hover:bg-white/5 hover:text-white",
          !item.available && "cursor-not-allowed opacity-55 hover:bg-transparent",
        );
        return item.available ? (
          <Link key={item.href} href={item.href} className={cls} aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined} onClick={onNavigate}>
            {content}
          </Link>
        ) : (
          <span key={item.href} className={cls} aria-disabled="true" title={`${item.label} (coming soon)`}>{content}</span>
        );
      })}
    </nav>
  );
}

const SIDEBAR_KEY = "tp.sidebar";
const SIDEBAR_EVENT = "tp-sidebar";
function subscribeSidebar(cb: () => void) {
  window.addEventListener(SIDEBAR_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const readSidebar = () => localStorage.getItem(SIDEBAR_KEY) === "collapsed";

export function AppSidebar({ items, orgName }: { items: AppNavItem[]; orgName: string }) {
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebar, () => false);
  function toggle() {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "open" : "collapsed");
    window.dispatchEvent(new Event(SIDEBAR_EVENT));
  }
  return (
    <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] lg:flex", collapsed ? "w-16" : "w-64")}>
      <div className={cn("flex h-16 items-center gap-2 px-4", collapsed && "justify-center px-0")}>
        <LogoMark className="size-7" />
        {!collapsed && <span className="font-semibold text-white">{brand.name}</span>}
      </div>
      {!collapsed && (
        <div className="mx-3 mb-3 flex items-center gap-2 rounded-md bg-white/5 px-3 py-2 text-xs">
          <BuildingIcon className="size-3.5 text-sidebar-muted" aria-hidden />
          <span className="truncate text-sidebar-foreground">{orgName}</span>
        </div>
      )}
      <div className="flex-1 overflow-y-auto pb-4"><SidebarNav items={items} collapsed={collapsed} /></div>
      <button onClick={toggle} className="flex h-12 items-center gap-2 border-t border-white/10 px-4 text-xs text-sidebar-muted hover:text-white" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <PanelLeftOpenIcon className="mx-auto size-4" /> : <><PanelLeftCloseIcon className="size-4" /> Collapse</>}
      </button>
    </aside>
  );
}
