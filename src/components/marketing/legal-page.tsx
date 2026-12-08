import { AlertTriangleIcon } from "lucide-react";
import { Section } from "./sections";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <Section>
      <article className="mx-auto max-w-3xl">
        <h1 className="text-4xl font-bold tracking-tight text-primary">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
        <div role="note" className="mt-6 flex gap-3 rounded-lg border border-warning/40 bg-warning-soft p-4 text-sm">
          <AlertTriangleIcon className="size-5 shrink-0 text-warning" aria-hidden />
          <p><strong>Draft pending legal review.</strong> This document is a working draft and must be reviewed by a qualified attorney before launch.</p>
        </div>
        <div className="mt-8 space-y-6 leading-relaxed [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-primary [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
          {children}
        </div>
      </article>
    </Section>
  );
}
