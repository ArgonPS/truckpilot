import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenIcon } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/sections";
import { EmptyState } from "@/components/ui/empty-state";
import { listPublishedPosts } from "@/server/modules/catalog";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blog & resources", description: "Plain-English guides on trucking compliance topics for owner-operators and small fleets.", alternates: { canonical: "/resources" } };

export default async function ResourcesPage() {
  const posts = await listPublishedPosts();
  return (
    <>
      <PageHero eyebrow="Resources" title="Guides for running a compliant operation" intro="Educational articles in plain English. Always confirm current requirements with the official source." />
      <Section className="pt-4 sm:pt-8">
        {posts.length === 0 ? (
          <EmptyState icon={BookOpenIcon} title="No articles yet" description="We're working on our first guides." />
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <Link key={p.slug} href={`/resources/${p.slug}`} className="group rounded-xl border bg-card p-6 transition-shadow hover:shadow-md">
                <p className="text-xs text-muted-foreground">{formatDate(p.publishedAt)}</p>
                <h2 className="mt-2 text-lg font-semibold text-primary group-hover:text-accent">{p.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{p.excerpt}</p>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
