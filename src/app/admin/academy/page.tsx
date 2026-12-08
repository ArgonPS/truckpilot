import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listCoursesForAdmin } from "@/server/modules/academy";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Academy" };

export default async function AdminAcademyPage() {
  const staff = await requireStaff("admin:content:manage");
  const courses = await listCoursesForAdmin(staff);
  return (
    <>
      <PageHeader title="Training academy" description="Courses customers can take. Only published courses are visible. Record a reviewer once a qualified professional has checked a regulatory course." />
      <Card>
        <Table data-testid="admin-courses">
          <TableHeader><TableRow><TableHead>Course</TableHead><TableHead>Status</TableHead><TableHead>Reviewed by</TableHead><TableHead>Learners</TableHead><TableHead>Completions</TableHead></TableRow></TableHeader>
          <TableBody>
            {courses.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link href={`/admin/academy/${c.id}`} className="font-medium text-primary hover:underline">{c.title}</Link><span className="block text-xs text-muted-foreground">{c._count.modules} module(s)</span></TableCell>
                <TableCell><Badge variant={c.status === "PUBLISHED" ? "success" : "outline"}>{c.status.replace("_", " ").toLowerCase()}</Badge></TableCell>
                <TableCell className="text-sm">{c.reviewedByName ?? <span className="text-muted-foreground">Not reviewed</span>}</TableCell>
                <TableCell>{c._count.progress}</TableCell>
                <TableCell>{c._count.certificates}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
