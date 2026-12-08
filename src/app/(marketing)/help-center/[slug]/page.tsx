import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getPublicArticle } from "@/server/modules/knowledge";
import { NotFoundError } from "@/server/modules/scope";
import { Section } from "@/components/marketing/sections";
import { Markdown } from "@/components/content/markdown";
import { HelpfulButtons } from "@/components/help/help-forms";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  try {
    return await getPublicArticle(slug);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: PageProps<"/help-center/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { db } = await import("@/server/db/client");
  const a = await db.knowledgeArticle.findFirst({ where: { slug, status: "PUBLISHED" }, select: { title: true, summary: true } });
  return a ? { title: a.title, description: a.summary, alternates: { canonical: `/help-center/${slug}` } } : { title: "Help center" };
}

export default async function ArticlePage({ params }: PageProps<"/help-center/[slug]">) {
  const { slug } = await params;
  const a = await load(slug);
  return (
    <Section>
      <article className="mx-auto max-w-3xl" data-testid="kb-article">
        <Link href="/help-center" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Help center</Link>
        <p className="text-sm text-muted-foreground">{a.category}</p>
        <h1 className="text-3xl font-bold tracking-tight text-primary">{a.title}</h1>
        <p className="mt-2 text-muted-foreground">{a.summary}</p>
        <div className="mt-6"><Markdown source={a.body} /></div>
        {a.kind === "REGULATORY" && (
          <div className="mt-6 rounded-lg border bg-muted/40 p-4 text-sm">
            <p>Reviewed by {a.verifiedByName}{a.verifiedAt ? ` on ${formatDate(a.verifiedAt)}` : ""}. General information, not legal advice. Rules change; check the official sources.</p>
            {a.sources.length > 0 && <ul className="mt-2 list-disc pl-5">{a.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">{s.title}</a></li>)}</ul>}
          </div>
        )}
        <p className="mt-6 text-xs text-muted-foreground">Updated {formatDate(a.updatedAt)}</p>
        <div className="mt-6 border-t pt-4"><HelpfulButtons slug={a.slug} /></div>
      </article>
    </Section>
  );
}
