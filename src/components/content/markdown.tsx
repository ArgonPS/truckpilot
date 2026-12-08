import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A small, safe Markdown subset for admin-authored content (lessons, help articles): headings
 * (## / ###), paragraphs, "-" and "1." lists, **bold**, *italic*, `code` and [links](url).
 * Output is React elements only (no HTML injection); links allow https:, mailto: and site-relative paths.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  const blocks = source.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  return (
    <div className={className ?? "prose-content grid gap-3 text-sm leading-relaxed"}>
      {blocks.map((block, i) => renderBlock(block, i))}
    </div>
  );
}

function renderBlock(block: string, key: number): ReactNode {
  const lines = block.split("\n");
  if (/^###\s/.test(block)) return <h4 key={key} className="mt-2 font-semibold text-primary">{inline(block.replace(/^###\s+/, ""))}</h4>;
  if (/^##\s/.test(block)) return <h3 key={key} className="mt-3 text-base font-semibold text-primary">{inline(block.replace(/^##\s+/, ""))}</h3>;
  if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
    return <ul key={key} className="list-disc space-y-1 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ""))}</li>)}</ul>;
  }
  if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
    return <ol key={key} className="list-decimal space-y-1 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>)}</ol>;
  }
  if (/^>\s/.test(block)) return <blockquote key={key} className="border-l-2 border-accent pl-3 text-muted-foreground">{inline(block.replace(/^>\s?/gm, ""))}</blockquote>;
  return <p key={key}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>;
}

const TOKEN = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

export function safeHref(href: string): string | null {
  if (/^https:\/\/[^\s]+$/i.test(href) || /^mailto:[^\s]+$/i.test(href)) return href;
  if (/^\/(?!\/)[^\s]*$/.test(href)) return href;
  return null;
}

function inline(text: string): ReactNode[] {
  return text.split(TOKEN).filter(Boolean).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded bg-muted px-1 text-xs">{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2]);
      if (!href) return <span key={i}>{link[1]}</span>;
      return href.startsWith("/")
        ? <Link key={i} href={href} className="text-accent underline underline-offset-2">{link[1]}</Link>
        : <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">{link[1]}</a>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}
