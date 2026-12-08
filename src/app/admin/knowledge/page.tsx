import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listArticlesForAdmin } from "@/server/modules/knowledge";
import { assistantStats } from "@/server/modules/ai-support";
import { PageHeader } from "@/components/app/page-header";
import { ArticleForm } from "@/components/admin/knowledge-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Help center" };

export default async function AdminKnowledgePage() {
  const staff = await requireStaff("admin:content:manage");
  const [articles, stats] = await Promise.all([listArticlesForAdmin(staff), assistantStats(staff)]);
  const total = stats.rows.reduce((n, r) => n + r._count._all, 0);
  return (
    <>
      <PageHeader title="Help center" description="Articles for /help-center and the help assistant. Regulatory articles are hidden from customers and the assistant until a qualified reviewer is recorded." />
      <Card className="mb-6">
        <Table data-testid="admin-articles">
          <TableHeader><TableRow><TableHead>Article</TableHead><TableHead>Kind</TableHead><TableHead>Status</TableHead><TableHead>Views</TableHead><TableHead>Helpful</TableHead></TableRow></TableHeader>
          <TableBody>
            {articles.map((a) => (
              <TableRow key={a.id}>
                <TableCell><Link href={`/admin/knowledge/${a.id}`} className="font-medium text-primary hover:underline">{a.title}</Link><span className="block text-xs text-muted-foreground">{a.category}</span></TableCell>
                <TableCell>{a.kind === "REGULATORY" ? (a.verifiedAt ? <Badge variant="success">regulatory, verified</Badge> : <Badge variant="warning">regulatory, unverified</Badge>) : <Badge variant="outline">product</Badge>}</TableCell>
                <TableCell><Badge variant={a.status === "PUBLISHED" ? "success" : "outline"}>{a.status.replace("_", " ").toLowerCase()}</Badge></TableCell>
                <TableCell>{a.views}</TableCell>
                <TableCell>{a.helpfulYes} yes · {a.helpfulNo} no</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Assistant, last 30 days</CardTitle></CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <p>{total} questions</p>
            {stats.rows.map((r) => <p key={r.outcome} className="text-muted-foreground">{r.outcome.replace("_", " ")}: {r._count._all} · {(r._sum.inputTokens ?? 0) + (r._sum.outputTokens ?? 0)} tokens</p>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Questions without an answer</CardTitle></CardHeader>
          <CardContent>
            {stats.recentUnanswered.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
              <ul className="grid gap-1 text-sm">{stats.recentUnanswered.map((q, i) => <li key={i}><span className="text-xs text-muted-foreground">{formatDate(q.createdAt)}</span> {q.question}</li>)}</ul>
            )}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>New article</CardTitle></CardHeader>
        <CardContent><ArticleForm article={null} /></CardContent>
      </Card>
    </>
  );
}
