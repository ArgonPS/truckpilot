import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Section, CtaBanner } from "@/components/marketing/sections";
import { getPublishedPost } from "@/server/modules/catalog";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/resources/[slug]">): Promise<Metadata> {
  const post = await getPublishedPost((await params).slug);
  return post ? { title: post.title, description: post.excerpt, alternates: { canonical: `/resources/${post.slug}` } } : { title: "Article not found" };
}

export default async function PostPage({ params }: PageProps<"/resources/[slug]">) {
  const post = await getPublishedPost((await params).slug);
  if (!post) notFound();
  return (
    <>
      <Section>
        <article className="mx-auto max-w-3xl">
          <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground"><Link href="/resources" className="hover:text-foreground">Resources</Link></nav>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-primary">{post.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">{post.authorName} · {formatDate(post.publishedAt)}</p>
          {/* Body is plain text with paragraph breaks; rendered as text, never as HTML. */}
          <div className="mt-8 space-y-5 text-lg leading-relaxed">
            {post.body.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}
          </div>
          <p className="mt-10 rounded-lg bg-muted p-4 text-sm text-muted-foreground">This article is general information, not legal advice. Requirements depend on your operation; confirm with FMCSA or a qualified professional.</p>
        </article>
      </Section>
      <CtaBanner />
    </>
  );
}
