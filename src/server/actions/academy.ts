"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext, requireStaff } from "@/server/auth/session";
import { addModule, assignCourse, completeLesson, saveLesson, saveQuiz, submitQuiz, updateCourseMeta } from "@/server/modules/academy";
import { formObject, toActionError, type ActionState } from "./_result";

export async function completeLessonAction(lessonId: string, slug: string): Promise<ActionState> {
  const ctx = await requireOrgContext("training:access");
  try {
    const r = await completeLesson(ctx, lessonId);
    revalidatePath(`/app/academy/${slug}`);
    return { ok: true, message: r.complete ? "Course complete. Your completion record is ready." : "Lesson marked complete." };
  } catch (err) {
    return toActionError(err);
  }
}

export type QuizResult = ActionState & { score?: number; passed?: boolean; passingScore?: number; results?: { id: string; correct: boolean; correctIndex: number; explanation: string }[] };

export async function submitQuizAction(quizId: string, slug: string, _prev: QuizResult, fd: FormData): Promise<QuizResult> {
  const ctx = await requireOrgContext("training:access");
  const answers: Record<string, number> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("q:") && typeof v === "string" && /^\d+$/.test(v)) answers[k.slice(2)] = Number(v);
  try {
    const r = await submitQuiz(ctx, quizId, answers);
    revalidatePath(`/app/academy/${slug}`);
    return { ok: true, message: r.passed ? `Passed with ${r.score}%.` : `Scored ${r.score}%. You need ${r.passingScore}% to pass. Review the explanations and try again.`, score: r.score, passed: r.passed, passingScore: r.passingScore, results: r.results };
  } catch (err) {
    return toActionError(err);
  }
}

export async function assignCourseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("training:assign");
  try {
    const r = await assignCourse(ctx, { courseId: String(fd.get("courseId") ?? ""), userIds: fd.getAll("userIds").map(String), dueOn: String(fd.get("dueOn") ?? "") });
    revalidatePath("/app/academy/team");
    return { ok: true, message: `Assigned to ${r.assigned} ${r.assigned === 1 ? "person" : "people"}.` };
  } catch (err) {
    return toActionError(err);
  }
}

// ── Admin ──

export async function updateCourseMetaAction(courseId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  try {
    await updateCourseMeta(staff, courseId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/academy/${courseId}`);
  revalidatePath("/app/academy");
  return { ok: true, message: "Course saved." };
}

export async function saveLessonAction(courseId: string, moduleId: string, lessonId: string | undefined, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  try {
    await saveLesson(staff, { moduleId, lessonId, title: String(fd.get("title") ?? ""), body: String(fd.get("body") ?? "") });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/academy/${courseId}`);
  return { ok: true, message: "Lesson saved." };
}

export async function addModuleAction(courseId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  try {
    await addModule(staff, courseId, String(fd.get("title") ?? ""));
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/academy/${courseId}`);
  return { ok: true, message: "Module added." };
}

export async function saveQuizAction(courseId: string, moduleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff("admin:content:manage");
  try {
    await saveQuiz(staff, { moduleId, title: String(fd.get("title") ?? ""), passingScore: Number(fd.get("passingScore") ?? 80), questionsJson: String(fd.get("questions") ?? "") });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/admin/academy/${courseId}`);
  return { ok: true, message: "Quiz saved." };
}
