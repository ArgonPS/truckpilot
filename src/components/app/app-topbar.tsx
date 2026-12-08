"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogOutIcon, MenuIcon, SettingsIcon, ShieldIcon, UserIcon } from "lucide-react";
import type { AppNavItem } from "@/config/app-navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { SidebarNav } from "./app-sidebar";
import { LogoMark } from "@/components/logo";

export function AppTopbar({ items, user, orgName, isStaff }: { items: AppNavItem[]; user: { name: string; email: string }; orgName: string; isStaff: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation"><MenuIcon className="size-5" /></Button></SheetTrigger>
        <SheetContent title="Navigation" className="bg-sidebar pt-4 text-sidebar-foreground">
          <div className="mb-4 flex items-center gap-2 px-4"><LogoMark className="size-7" /><span className="truncate font-semibold text-white">{orgName}</span></div>
          <div className="overflow-y-auto"><SidebarNav items={items} onNavigate={() => setOpen(false)} /></div>
        </SheetContent>
      </Sheet>
      <p className="truncate font-medium lg:hidden">{orgName}</p>
      <div className="ml-auto flex items-center gap-2">
        {isStaff && <Button variant="outline" size="sm" asChild><Link href="/admin"><ShieldIcon /> Staff console</Link></Button>}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-label="Account menu">
            {initials || <UserIcon className="size-4" />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel><span className="block font-medium text-foreground">{user.name}</span>{user.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link href="/app/settings"><SettingsIcon /> Settings</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href="/app/settings/security"><ShieldIcon /> Security</Link></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={async () => { await authClient.signOut(); router.push("/login"); router.refresh(); }}><LogOutIcon /> Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
