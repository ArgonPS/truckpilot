"use client";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { saveArticleAction, verifyArticleAction } from "@/server/actions/knowledge";

type A = { id: string; slug: string; title: string; summary: string; body: string; category: string; kind: string; status: string; sortOrder: number; sources: string } | null;

export function ArticleForm({ article }: { article: A }) {
  const [state, action, pending] = useAction(saveArticleAction.bind(null, article?.id ?? null));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="article-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="title" label="Title" defaultValue={article?.title} required error={e.title} />
        <TextField name="slug" label="Slug" defaultValue={article?.slug} required error={e.slug} />
        <TextField name="category" label="Category" defaultValue={article?.category ?? "Getting started"} required error={e.category} />
        <SelectField name="kind" label="Kind" defaultValue={article?.kind ?? "PRODUCT"} options={[["PRODUCT", "Product help"], ["REGULATORY", "Regulatory information (needs verification)"]]} />
        <SelectField name="status" label="Status" defaultValue={article?.status ?? "DRAFT"} options={[["DRAFT", "Draft"], ["IN_REVIEW", "In review"], ["PUBLISHED", "Published"], ["ARCHIVED", "Archived"]]} />
        <TextField name="sortOrder" label="Sort order" type="number" defaultValue={article?.sortOrder ?? 0} />
      </div>
      <TextField name="summary" label="Summary" defaultValue={article?.summary} required error={e.summary} />
      <TextAreaField name="body" label="Body (Markdown)" defaultValue={article?.body} rows={16} required error={e.body} />
      <TextAreaField name="sources" label="Official sources (JSON)" defaultValue={article?.sources ?? "[]"} rows={4} className="font-mono" error={e.sources}
        hint='Required for regulatory articles, e.g. [{"title":"49 CFR 391.51","url":"https://www.ecfr.gov/current/title-49/section-391.51"}]. Editing a regulatory article clears its verification.' />
      <SubmitButton pending={pending} className="w-fit">Save article</SubmitButton>
    </form>
  );
}

export function VerifyArticleForm({ id }: { id: string }) {
  const [state, action, pending] = useAction(verifyArticleAction.bind(null, id));
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <TextField name="reviewer" label="Verified by (name and credentials)" required error={state.errors?.form} />
      <SubmitButton pending={pending} variant="outline">Record verification</SubmitButton>
    </form>
  );
}
