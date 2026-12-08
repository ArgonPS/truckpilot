import Link from "next/link";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path d="M9 22.5 15.2 9.5h1.6L23 22.5" fill="none" stroke="white" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
      <path d="m11.5 17.5 3.3 3.3 6.7-7.3" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ href = "/", className, inverted }: { href?: string; className?: string; inverted?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", inverted ? "text-white" : "text-primary", className)}>
      <LogoMark />
      <span className="text-lg">{brand.name}</span>
    </Link>
  );
}
