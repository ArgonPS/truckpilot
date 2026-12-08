import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AwardIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getCourse } from "@/server/modules/academy";
import { getEntitlements } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { Markdown } from "@/components/content/markdown";
import { CompleteLessonButton, QuizForm } from "@/components/academy/academy-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Course" };

export default async function CoursePage({ params }: PageProps<"/app/academy/[slug]">) {
  const ctx = await requireOrgContext("training:access");
  const { slug } = await params;
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.academy")) return <UpgradeNotice feature="feature.academy" canManageBilling={ctx.permissions.has("billing:manage")} />;
  let course;
  try { course = await getCourse(ctx, slug); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  const done = new Set(course.progress?.completedLessonIds ?? []);
  const sources = course.sources as { label: string; url: string }[];
  const readOnly = !ent.access.canWrite;
  return (
    <>
      <PageHeader title={course.title} description={course.summary}
        actions={course.certificate && <Button variant="accent" asChild><Link href={`/app/academy/certificates/${course.certificate.id}`}><AwardIcon /> Completion record</Link></Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-testid="course-progress">
        <Badge variant={course.progress?.completedAt ? "success" : "secondary"}>{course.progress?.percentComplete ?? 0}% complete</Badge>
        {sources.length > 0 && (course.reviewedByName
          ? <Badge variant="outline">Reviewed by {course.reviewedByName}</Badge>
          : <Badge variant="outline">Not yet professionally reviewed</Badge>)}
        {readOnly && <Badge variant="warning">Read-only account: progress can&apos;t be saved</Badge>}
      </div>
      {sources.length > 0 && (
        <p className="mb-4 rounded-md bg-muted p-3 text-xs text-muted-foreground">
          Educational summary, not legal advice. Regulations change: check the official sources below and ask a qualified professional about your situation.
        </p>
      )}
      <div className="grid gap-6">
        {course.modules.map((m, mi) => (
          <section key={m.id} aria-labelledby={`m-${m.id}`} className="grid gap-4">
            <h2 id={`m-${m.id}`} className="text-lg font-semibold text-primary">Module {mi + 1}: {m.title}</h2>
            {m.lessons.map((l, li) => (
              <Card key={l.id} data-testid="lesson">
                <CardHeader><CardTitle className="text-base">{mi + 1}.{li + 1} {l.title}</CardTitle></CardHeader>
                <CardContent className="grid gap-4">
                  <Markdown source={l.body ?? ""} />
                  <div><CompleteLessonButton lessonId={l.id} slug={course.slug} done={done.has(l.id)} disabled={readOnly} /></div>
                </CardContent>
              </Card>
            ))}
            {m.quizzes.map((q) => {
              const best = course.attempts.filter((a) => a.quizId === q.id).reduce((b, a) => Math.max(b, a.score), -1);
              return (
                <Card key={q.id}>
                  <CardHeader>
                    <CardTitle className="text-base">{q.title}</CardTitle>
                    {best >= 0 && <p className="text-xs text-muted-foreground">Best score so far: {best}%{best >= q.passingScore ? " (passed)" : ""}</p>}
                  </CardHeader>
                  <CardContent><QuizForm quiz={q} slug={course.slug} disabled={readOnly} /></CardContent>
                </Card>
              );
            })}
          </section>
        ))}
        {sources.length > 0 && (
          <Card>
            <CardHeader><CardTitle className="text-base">Official sources</CardTitle></CardHeader>
            <CardContent><ul className="list-disc space-y-1 pl-5 text-sm">{sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">{s.label}</a></li>)}</ul></CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
