import Link from "next/link";
import { Logo } from "@/components/logo";
import { brand } from "@/config/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">{children}</div>
        </main>
        <p className="text-xs text-muted-foreground">
          {brand.name} is an independent private company, not a government agency. <Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link>
        </p>
      </div>
      <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-center lg:p-16">
        <div aria-hidden className="absolute -top-32 -right-32 size-96 rounded-full bg-accent/30 blur-3xl" />
        <h2 className="relative text-3xl font-bold tracking-tight">{brand.tagline}</h2>
        <p className="relative mt-4 max-w-md text-white/75">{brand.description}</p>
        <ul className="relative mt-8 space-y-3 text-sm text-white/85">
          <li>✓ Deadlines and reminders in one place</li>
          <li>✓ Private, encrypted document storage</li>
          <li>✓ Cancel anytime from your billing page</li>
        </ul>
      </aside>
    </div>
  );
}
