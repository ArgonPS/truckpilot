import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRightIcon, CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-sm font-semibold tracking-wide text-accent uppercase", className)}>{children}</p>;
}

export function SectionHeading({ eyebrow, title, intro, align = "center" }: { eyebrow?: string; title: string; intro?: React.ReactNode; align?: "center" | "left" }) {
  return (
    <div className={cn("max-w-2xl", align === "center" && "mx-auto text-center")}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-primary sm:text-4xl">{title}</h2>
      {intro && <p className="mt-4 text-lg text-muted-foreground">{intro}</p>}
    </div>
  );
}

export function Section({ className, children, id, muted }: { className?: string; children: React.ReactNode; id?: string; muted?: boolean }) {
  return (
    <section id={id} className={cn("py-16 sm:py-24", muted && "bg-muted", className)}>
      <div className="container-page">{children}</div>
    </section>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b bg-gradient-to-b from-accent-soft/60 to-background">
      <div className="container-page py-16 sm:py-20">
        <div className="max-w-3xl">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-primary sm:text-5xl">{title}</h1>
          {intro && <p className="mt-5 text-lg text-muted-foreground sm:text-xl">{intro}</p>}
          {children && <div className="mt-8">{children}</div>}
        </div>
      </div>
    </section>
  );
}

export interface Feature { icon: LucideIcon; title: string; body: string }

export function FeatureGrid({ features, columns = 3 }: { features: Feature[]; columns?: 2 | 3 }) {
  return (
    <div className={cn("mt-12 grid gap-6 sm:grid-cols-2", columns === 3 && "lg:grid-cols-3")}>
      {features.map(({ icon: Icon, title, body }) => (
        <div key={title} className="rounded-xl border bg-card p-6">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent"><Icon className="size-5" aria-hidden /></div>
          <h3 className="mt-4 font-semibold text-primary">{title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
        </div>
      ))}
    </div>
  );
}

export function CheckList({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((item) => (
        <li key={item} className="flex gap-2.5 text-sm">
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function CtaBanner({ title = "See where your compliance stands in minutes.", body = "Start with a free, no-obligation preliminary assessment. No credit card required." }: { title?: string; body?: string }) {
  return (
    <section className="py-16 sm:py-20">
      <div className="container-page">
        <div className="relative overflow-hidden rounded-2xl bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12">
          <div aria-hidden className="absolute -top-24 -right-24 size-72 rounded-full bg-accent/30 blur-3xl" />
          <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-white/75">{body}</p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button size="lg" variant="accent" asChild>
              <Link href="/assessment">Get My Free Compliance Assessment <ArrowRightIcon /></Link>
            </Button>
            <Button size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10" asChild>
              <Link href="/pricing">See pricing</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
