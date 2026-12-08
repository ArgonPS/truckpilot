"use client";
import { useActionState, useTransition } from "react";
import { CheckCircle2Icon, XCircleIcon } from "lucide-react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import {
  addModuleAction, assignCourseAction, completeLessonAction, saveLessonAction, saveQuizAction, submitQuizAction, updateCourseMetaAction,
  type QuizResult,
} from "@/server/actions/academy";

export function CompleteLessonButton({ lessonId, slug, done, disabled }: { lessonId: string; slug: string; done: boolean; disabled?: boolean }) {
  const [pending, start] = useTransition();
  if (done) return <span className="inline-flex items-center gap-1 text-sm font-medium text-success"><CheckCircle2Icon className="size-4" /> Completed</span>;
  return (
    <Button size="sm" variant="outline" disabled={pending || disabled} data-testid={`complete-${lessonId}`}
      onClick={() => start(async () => {
        const r = await completeLessonAction(lessonId, slug);
        if (r.ok) toast.success(r.message); else toast.error(r.message);
      })}>
      Mark lesson complete
    </Button>
  );
}

export function QuizForm({ quiz, slug, disabled }: { quiz: { id: string; title: string; passingScore: number; questions: { id: string; prompt: string; options: string[] }[] }; slug: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState<QuizResult, FormData>(submitQuizAction.bind(null, quiz.id, slug), { ok: false });
  const result = (id: string) => state.results?.find((r) => r.id === id);
  return (
    <form action={action} className="grid gap-5" data-testid={`quiz-${quiz.id}`}>
      {quiz.questions.map((q, qi) => {
        const r = result(q.id);
        return (
          <fieldset key={q.id} className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{qi + 1}. {q.prompt}</legend>
            {q.options.map((o, oi) => (
              <label key={oi} className={cn("flex items-start gap-2 rounded-md border p-2 text-sm", r && oi === r.correctIndex && "border-success bg-success/5")}>
                <input type="radio" name={`q:${q.id}`} value={oi} required className="mt-0.5" /> {o}
              </label>
            ))}
            {r && (
              <p className={cn("flex items-start gap-1 text-xs", r.correct ? "text-success" : "text-destructive")}>
                {r.correct ? <CheckCircle2Icon className="size-4 shrink-0" /> : <XCircleIcon className="size-4 shrink-0" />}
                <span>{r.correct ? "Correct." : "Not quite."} {r.explanation}</span>
              </p>
            )}
          </fieldset>
        );
      })}
      {state.message && <p role="status" data-testid="quiz-result" className={cn("rounded-md p-3 text-sm font-medium", state.passed ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>{state.message}</p>}
      <div><SubmitButton pending={pending} disabled={disabled}>{state.results ? "Submit again" : "Submit answers"}</SubmitButton> <span className="ml-2 text-xs text-muted-foreground">Pass mark {quiz.passingScore}%</span></div>
    </form>
  );
}

export function AssignCourseForm({ courses, members }: { courses: { id: string; title: string }[]; members: { userId: string; name: string; role: string }[] }) {
  const [state, action, pending] = useAction(assignCourseAction);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="assign-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="courseId" label="Course" options={courses.map((c) => [c.id, c.title] as [string, string])} error={e.courseId} />
        <TextField name="dueOn" label="Due date (optional)" type="date" error={e.dueOn} />
      </div>
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium">Assign to</legend>
        {e.userIds && <p className="text-xs text-destructive">{e.userIds}</p>}
        <div className="grid gap-1 sm:grid-cols-2">
          {members.map((m) => (
            <label key={m.userId} className="flex items-center gap-2 text-sm"><input type="checkbox" name="userIds" value={m.userId} className="size-4" /> {m.name} <span className="text-xs text-muted-foreground">{m.role}</span></label>
          ))}
        </div>
      </fieldset>
      <div><SubmitButton pending={pending}>Assign course</SubmitButton></div>
    </form>
  );
}

// ── Admin ──

export function CourseMetaForm({ course }: { course: { id: string; title: string; summary: string; level: string; estimatedMinutes: number; audience: string; status: string; reviewedByName: string | null } }) {
  const [state, action, pending] = useAction(updateCourseMetaAction.bind(null, course.id));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" data-testid="course-meta-form">
      <TextField name="title" label="Title" defaultValue={course.title} error={e.title} />
      <TextAreaField name="summary" label="Summary" defaultValue={course.summary} rows={2} error={e.summary} />
      <div className="grid gap-4 sm:grid-cols-4">
        <SelectField name="level" label="Level" defaultValue={course.level} options={[["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]]} />
        <TextField name="estimatedMinutes" label="Minutes" type="number" min={1} defaultValue={course.estimatedMinutes} error={e.estimatedMinutes} />
        <SelectField name="audience" label="Audience" defaultValue={course.audience} options={[["all", "Everyone"], ["owners", "Owners and managers"], ["drivers", "Drivers"]]} />
        <SelectField name="status" label="Status" defaultValue={course.status} options={[["DRAFT", "Draft"], ["IN_REVIEW", "In review"], ["PUBLISHED", "Published"], ["ARCHIVED", "Archived"]]} />
      </div>
      <TextField name="reviewedByName" label="Reviewed by (name and credentials)" defaultValue={course.reviewedByName ?? ""} error={e.reviewedByName}
        hint="Fill in only after a qualified professional has reviewed the content. Learners see 'Not yet professionally reviewed' until then." />
      <div><SubmitButton pending={pending}>Save course</SubmitButton></div>
    </form>
  );
}

export function LessonForm({ courseId, moduleId, lesson }: { courseId: string; moduleId: string; lesson?: { id: string; title: string; body: string | null } }) {
  const [state, action, pending] = useAction(saveLessonAction.bind(null, courseId, moduleId, lesson?.id));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-3">
      <TextField name="title" label="Lesson title" defaultValue={lesson?.title} error={e.title} />
      <TextAreaField name="body" label="Body (Markdown: ## headings, - lists, **bold**, [link](https://…))" rows={lesson ? 10 : 5} defaultValue={lesson?.body ?? ""} error={e.body} className="font-mono" />
      <div><SubmitButton pending={pending} size="sm">{lesson ? "Save lesson" : "Add lesson"}</SubmitButton></div>
    </form>
  );
}

export function ModuleForm({ courseId }: { courseId: string }) {
  const [, action, pending] = useAction(addModuleAction.bind(null, courseId));
  return (
    <form action={action} className="flex items-end gap-2">
      <TextField name="title" label="New module title" className="flex-1" />
      <SubmitButton pending={pending} size="sm" variant="outline">Add module</SubmitButton>
    </form>
  );
}

export function QuizEditor({ courseId, moduleId, quiz }: { courseId: string; moduleId: string; quiz?: { title: string; passingScore: number; questions: unknown } }) {
  const [state, action, pending] = useAction(saveQuizAction.bind(null, courseId, moduleId));
  const e = state.errors ?? {};
  const sample = JSON.stringify([{ id: "q1", prompt: "Question?", options: ["A", "B"], correctIndex: 0, explanation: "Why A is right." }], null, 2);
  return (
    <form action={action} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <TextField name="title" label="Quiz title" defaultValue={quiz?.title ?? "Check your understanding"} error={e.title} />
        <TextField name="passingScore" label="Pass mark (%)" type="number" min={1} max={100} defaultValue={quiz?.passingScore ?? 80} />
      </div>
      <TextAreaField name="questions" label="Questions (JSON)" rows={10} className="font-mono" defaultValue={quiz ? JSON.stringify(quiz.questions, null, 2) : sample} error={e.form ?? e["0"]} />
      <div><SubmitButton pending={pending} size="sm">Save quiz</SubmitButton></div>
    </form>
  );
}
