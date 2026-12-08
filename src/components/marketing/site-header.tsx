"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon, MenuIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger, SheetClose } from "@/components/ui/sheet";
import { marketingNav } from "@/config/navigation";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {marketingNav.map((item) =>
            "items" in item ? (
              <DropdownMenu key={item.label}>
                <DropdownMenuTrigger className="inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-foreground/80 hover:text-foreground">
                  {item.label} <ChevronDownIcon className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-80 p-2">
                  {item.items.map((sub) => (
                    <DropdownMenuItem key={sub.href} asChild className="flex-col items-start gap-0.5 p-2.5">
                      <Link href={sub.href}>
                        <span className="font-medium">{sub.label}</span>
                        <span className="text-xs text-muted-foreground">{sub.description}</span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={cn("rounded-md px-3 py-2 text-sm font-medium text-foreground/80 hover:text-foreground", pathname === item.href && "text-foreground")}
                aria-current={pathname === item.href ? "page" : undefined}
              >
                {item.label}
              </Link>
            ),
          )}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Button variant="ghost" asChild><Link href="/login">Log in</Link></Button>
          <Button variant="accent" asChild><Link href="/assessment">Free assessment</Link></Button>
        </div>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><MenuIcon className="size-5" /></Button>
          </SheetTrigger>
          <SheetContent side="right" title="Menu" className="bg-background p-6">
            <Logo className="mb-6" />
            <nav aria-label="Mobile" className="flex flex-col gap-1 overflow-y-auto">
              {marketingNav.flatMap((item): { href: string; label: string }[] => ("items" in item ? [...item.items] : [item])).map((item) => (
                <SheetClose asChild key={item.href}>
                  <Link href={item.href} className="rounded-md px-2 py-2.5 font-medium hover:bg-muted">{item.label}</Link>
                </SheetClose>
              ))}
            </nav>
            <div className="mt-auto grid gap-2 pt-6">
              <Button variant="outline" asChild><Link href="/login">Log in</Link></Button>
              <Button variant="accent" asChild><Link href="/assessment">Get my free assessment</Link></Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
