import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { getCourseForAdmin } from "@/server/modules/academy";
import { NotFoundError } from "@/server/modules/scope";
import { PageHeader } from "@/components/app/page-header";
import { CourseMetaForm, LessonForm, ModuleForm, QuizEditor } from "@/components/academy/academy-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Edit course" };

export default async function AdminCoursePage({ params }: PageProps<"/admin/academy/[id]">) {
  const staff = await requireStaff("admin:content:manage");
  const { id } = await params;
  let course;
  try { course = await getCourseForAdmin(staff, id); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  return (
    <>
      <PageHeader title={course.title} description={`/${course.slug}`} />
      <Card className="mb-6"><CardHeader><CardTitle className="text-base">Course details</CardTitle></CardHeader><CardContent><CourseMetaForm course={course} /></CardContent></Card>
      {course.modules.map((m) => (
        <Card key={m.id} className="mb-6">
          <CardHeader><CardTitle className="text-base">Module: {m.title}</CardTitle></CardHeader>
          <CardContent className="grid gap-6">
            {m.lessons.map((l) => <div key={l.id} className="rounded-lg border p-4"><LessonForm courseId={course.id} moduleId={m.id} lesson={l} /></div>)}
            <div className="rounded-lg border border-dashed p-4"><LessonForm courseId={course.id} moduleId={m.id} /></div>
            <div className="rounded-lg border p-4"><QuizEditor courseId={course.id} moduleId={m.id} quiz={m.quizzes[0]} /></div>
          </CardContent>
        </Card>
      ))}
      <Card><CardContent className="pt-6"><ModuleForm courseId={course.id} /></CardContent></Card>
    </>
  );
}
