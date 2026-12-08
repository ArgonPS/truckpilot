import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { listArticlesForAdmin } from "@/server/modules/knowledge";
import { PageHeader } from "@/components/app/page-header";
import { ArticleForm, VerifyArticleForm } from "@/components/admin/knowledge-forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Edit article" };

export default async function AdminArticlePage({ params }: PageProps<"/admin/knowledge/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("admin:content:manage");
  const a = (await listArticlesForAdmin(staff)).find((x) => x.id === id);
  if (!a) notFound();
  return (
    <>
      <PageHeader title={a.title} description={`${a.views} views · ${a.helpfulYes} found it helpful · ${a.helpfulNo} didn't`} />
      <div className="grid gap-6">
        <Card><CardContent className="pt-6"><ArticleForm article={{ ...a, sources: JSON.stringify(a.sources, null, 2) }} /></CardContent></Card>
        {a.kind === "REGULATORY" && (
          <Card>
            <CardHeader>
              <CardTitle>Verification</CardTitle>
              <CardDescription>{a.verifiedAt ? `Verified by ${a.verifiedByName} on ${formatDate(a.verifiedAt)}.` : "Not verified. Customers and the help assistant can't see this article until a qualified reviewer checks it against its sources."}</CardDescription>
            </CardHeader>
            <CardContent><VerifyArticleForm id={a.id} /></CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
