import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, assertStaffPermission, type StaffContext, type TenantContext } from "@/server/auth/session";
import { NotFoundError } from "@/server/modules/scope";
import { assertEntitlement } from "@/server/modules/billing";

export class AcademyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcademyError";
  }
}

export const questionSchema = z.object({
  id: z.string().trim().min(1).max(20),
  prompt: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
  correctIndex: z.number().int().min(0),
  explanation: z.string().trim().max(800).default(""),
}).refine((q) => q.correctIndex < q.options.length, { message: "correctIndex must point at an option", path: ["correctIndex"] });
export const questionsSchema = z.array(questionSchema).min(1).max(30)
  .refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, "Question ids must be unique");
export type QuizQuestion = z.infer<typeof questionSchema>;

/** Questions as shown to learners: no answers or explanations until they submit. */
export function publicQuestions(raw: unknown) {
  const qs = questionsSchema.parse(raw);
  return qs.map(({ id, prompt, options }) => ({ id, prompt, options }));
}

/** Pure scoring: percentage of correct answers, rounded down. */
export function scoreQuiz(questions: QuizQuestion[], answers: Record<string, number>) {
  const results = questions.map((q) => ({ id: q.id, correct: answers[q.id] === q.correctIndex, correctIndex: q.correctIndex, explanation: q.explanation }));
  const score = Math.floor((results.filter((r) => r.correct).length / questions.length) * 100);
  return { score, results };
}

const publishedCourse = { status: "PUBLISHED" as const };

async function courseShape(courseId: string) {
  return db.course.findUniqueOrThrow({
    where: { id: courseId },
    include: { modules: { orderBy: { sortOrder: "asc" }, include: { lessons: { orderBy: { sortOrder: "asc" }, select: { id: true } }, quizzes: { select: { id: true, passingScore: true } } } } },
  });
}

/** Percent of lessons completed plus quizzes passed; completion issues a certificate once. */
async function recomputeProgress(ctx: TenantContext, courseId: string) {
  const course = await courseShape(courseId);
  const lessonIds = course.modules.flatMap((m) => m.lessons.map((l) => l.id));
  const quizIds = course.modules.flatMap((m) => m.quizzes.map((q) => q.id));
  const progress = await db.courseProgress.upsert({
    where: { courseId_userId_organizationId: { courseId, userId: ctx.userId, organizationId: ctx.organizationId } },
    update: {},
    create: { courseId, userId: ctx.userId, organizationId: ctx.organizationId },
  });
  const passed = quizIds.length
    ? await db.quizAttempt.findMany({ where: { organizationId: ctx.organizationId, userId: ctx.userId, quizId: { in: quizIds }, passed: true }, distinct: ["quizId"], select: { quizId: true } })
    : [];
  const doneLessons = progress.completedLessonIds.filter((id) => lessonIds.includes(id)).length;
  const total = lessonIds.length + quizIds.length;
  const percent = total === 0 ? 0 : Math.round(((doneLessons + passed.length) / total) * 100);
  const complete = total > 0 && doneLessons === lessonIds.length && passed.length === quizIds.length;
  await db.$transaction(async (tx) => {
    await tx.courseProgress.update({
      where: { id: progress.id },
      data: { percentComplete: percent, completedAt: complete ? (progress.completedAt ?? new Date()) : null },
    });
    if (complete && !progress.completedAt) {
      const existing = await tx.certificate.findFirst({ where: { organizationId: ctx.organizationId, courseId, userId: ctx.userId } });
      if (!existing) {
        const cert = await tx.certificate.create({ data: { organizationId: ctx.organizationId, courseId, userId: ctx.userId, verificationCode: randomBytes(9).toString("base64url") } });
        await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "academy.course.completed", targetType: "course", targetId: courseId, metadata: { certificate: cert.id } }, tx);
      }
    }
  });
  return { percent, complete };
}

export async function listCourses(ctx: TenantContext) {
  assertPermission(ctx, "training:access");
  const [courses, progress, assignments] = await Promise.all([
    db.course.findMany({ where: publishedCourse, orderBy: [{ sortOrder: "asc" }, { title: "asc" }], select: { id: true, slug: true, title: true, summary: true, level: true, estimatedMinutes: true, audience: true, reviewedByName: true, sources: true } }),
    db.courseProgress.findMany({ where: { organizationId: ctx.organizationId, userId: ctx.userId } }),
    db.courseAssignment.findMany({ where: { organizationId: ctx.organizationId, userId: ctx.userId } }),
  ]);
  return courses.map((c) => ({
    ...c,
    progress: progress.find((p) => p.courseId === c.id) ?? null,
    assignment: assignments.find((a) => a.courseId === c.id) ?? null,
  }));
}

export async function getCourse(ctx: TenantContext, slug: string) {
  assertPermission(ctx, "training:access");
  const course = await db.course.findFirst({
    where: { slug, ...publishedCourse },
    include: { modules: { orderBy: { sortOrder: "asc" }, include: { lessons: { orderBy: { sortOrder: "asc" } }, quizzes: true } } },
  });
  if (!course) throw new NotFoundError("Course");
  const [progress, attempts, certificate] = await Promise.all([
    db.courseProgress.findUnique({ where: { courseId_userId_organizationId: { courseId: course.id, userId: ctx.userId, organizationId: ctx.organizationId } } }),
    db.quizAttempt.findMany({ where: { organizationId: ctx.organizationId, userId: ctx.userId, quiz: { module: { courseId: course.id } } }, orderBy: { createdAt: "desc" } }),
    db.certificate.findFirst({ where: { organizationId: ctx.organizationId, userId: ctx.userId, courseId: course.id } }),
  ]);
  return {
    ...course,
    modules: course.modules.map((m) => ({ ...m, quizzes: m.quizzes.map((q) => ({ id: q.id, title: q.title, passingScore: q.passingScore, questions: publicQuestions(q.questions) })) })),
    progress, attempts, certificate,
  };
}

async function lessonInPublishedCourse(lessonId: string) {
  const lesson = await db.lesson.findFirst({ where: { id: lessonId, module: { course: publishedCourse } }, include: { module: { select: { courseId: true } } } });
  if (!lesson) throw new NotFoundError("Lesson");
  return lesson;
}

export async function completeLesson(ctx: TenantContext, lessonId: string) {
  assertPermission(ctx, "training:access");
  await assertEntitlement(ctx.organizationId, "feature.academy");
  const lesson = await lessonInPublishedCourse(lessonId);
  const courseId = lesson.module.courseId;
  const p = await db.courseProgress.upsert({
    where: { courseId_userId_organizationId: { courseId, userId: ctx.userId, organizationId: ctx.organizationId } },
    update: {},
    create: { courseId, userId: ctx.userId, organizationId: ctx.organizationId },
  });
  if (!p.completedLessonIds.includes(lessonId)) {
    await db.courseProgress.update({ where: { id: p.id }, data: { completedLessonIds: { push: lessonId } } });
  }
  return recomputeProgress(ctx, courseId);
}

export async function submitQuiz(ctx: TenantContext, quizId: string, answers: Record<string, number>) {
  assertPermission(ctx, "training:access");
  await assertEntitlement(ctx.organizationId, "feature.academy");
  const quiz = await db.quiz.findFirst({ where: { id: quizId, module: { course: publishedCourse } }, include: { module: { select: { courseId: true } } } });
  if (!quiz) throw new NotFoundError("Quiz");
  const questions = questionsSchema.parse(quiz.questions);
  const unanswered = questions.filter((q) => typeof answers[q.id] !== "number");
  if (unanswered.length) throw new AcademyError("Answer every question before submitting.");
  const { score, results } = scoreQuiz(questions, answers);
  const passed = score >= quiz.passingScore;
  await db.quizAttempt.create({ data: { organizationId: ctx.organizationId, quizId, userId: ctx.userId, answers, score, passed } });
  const progress = await recomputeProgress(ctx, quiz.module.courseId);
  return { score, passed, passingScore: quiz.passingScore, results, progress };
}

// ── Team assignments ────────────────────────────────────────────────

export const assignSchema = z.object({
  courseId: z.string().uuid(),
  userIds: z.array(z.string().uuid()).min(1, "Choose at least one person").max(500),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
});

export async function assignCourse(ctx: TenantContext, input: z.input<typeof assignSchema>) {
  assertPermission(ctx, "training:assign");
  await assertEntitlement(ctx.organizationId, "feature.academy");
  const data = assignSchema.parse(input);
  const course = await db.course.findFirst({ where: { id: data.courseId, ...publishedCourse } });
  if (!course) throw new NotFoundError("Course");
  // Only active members of this organization can be assigned.
  const members = await db.organizationMember.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", userId: { in: data.userIds } }, select: { userId: true } });
  const userIds = members.map((m) => m.userId!).filter(Boolean);
  if (userIds.length !== data.userIds.length) throw new AcademyError("Some people are not active members of your company.");
  await db.$transaction(async (tx) => {
    for (const userId of userIds) {
      await tx.courseAssignment.upsert({
        where: { organizationId_courseId_userId: { organizationId: ctx.organizationId, courseId: course.id, userId } },
        update: { dueOn: data.dueOn ? new Date(data.dueOn) : null },
        create: { organizationId: ctx.organizationId, courseId: course.id, userId, assignedById: ctx.userId, dueOn: data.dueOn ? new Date(data.dueOn) : null },
      });
    }
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "academy.course.assigned", targetType: "course", targetId: course.id, metadata: { users: userIds.length, dueOn: data.dueOn ?? null } }, tx);
  });
  return { assigned: userIds.length };
}

export async function teamProgress(ctx: TenantContext) {
  assertPermission(ctx, "training:assign");
  const [members, courses, assignments, progress] = await Promise.all([
    db.organizationMember.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", userId: { not: null } }, include: { user: { select: { id: true, name: true, email: true } }, role: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.course.findMany({ where: publishedCourse, orderBy: [{ sortOrder: "asc" }, { title: "asc" }], select: { id: true, title: true } }),
    db.courseAssignment.findMany({ where: { organizationId: ctx.organizationId } }),
    db.courseProgress.findMany({ where: { organizationId: ctx.organizationId } }),
  ]);
  return {
    courses,
    rows: members.map((m) => ({
      userId: m.user!.id, name: m.user!.name, email: m.user!.email, role: m.role.name,
      courses: courses.map((c) => {
        const a = assignments.find((x) => x.userId === m.userId && x.courseId === c.id);
        const p = progress.find((x) => x.userId === m.userId && x.courseId === c.id);
        return { courseId: c.id, assigned: Boolean(a), dueOn: a?.dueOn ?? null, percent: p?.percentComplete ?? 0, completedAt: p?.completedAt ?? null };
      }),
    })),
  };
}

/** Public certificate check. Shows only what a certificate states; no other account data. */
export async function verifyCertificate(code: string) {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(code)) return null;
  return db.certificate.findUnique({
    where: { verificationCode: code },
    select: { issuedAt: true, verificationCode: true, course: { select: { title: true } }, user: { select: { name: true } }, organization: { select: { name: true } } },
  });
}

export async function getCertificateForMember(ctx: TenantContext, id: string) {
  assertPermission(ctx, "training:access");
  const cert = await db.certificate.findFirst({ where: { id, organizationId: ctx.organizationId, userId: ctx.userId }, include: { course: { select: { title: true } }, user: { select: { name: true } }, organization: { select: { name: true } } } });
  if (!cert) throw new NotFoundError("Certificate");
  return cert;
}

// ── Admin (content management) ─────────────────────────────────────

export async function listCoursesForAdmin(staff: StaffContext) {
  assertStaffPermission(staff, "admin:content:manage");
  return db.course.findMany({ orderBy: [{ status: "asc" }, { sortOrder: "asc" }, { title: "asc" }], include: { _count: { select: { modules: true, progress: true, certificates: true } } } });
}

export async function getCourseForAdmin(staff: StaffContext, id: string) {
  assertStaffPermission(staff, "admin:content:manage");
  const c = await db.course.findUnique({ where: { id }, include: { modules: { orderBy: { sortOrder: "asc" }, include: { lessons: { orderBy: { sortOrder: "asc" } }, quizzes: true } } } });
  if (!c) throw new NotFoundError("Course");
  return c;
}

export const courseMetaSchema = z.object({
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(500),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  estimatedMinutes: z.coerce.number().int().min(1).max(600),
  audience: z.enum(["all", "owners", "drivers"]),
  status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]),
  reviewedByName: z.string().trim().max(200).optional().or(z.literal("").transform(() => undefined)),
});

export async function updateCourseMeta(staff: StaffContext, id: string, input: z.input<typeof courseMetaSchema>) {
  assertStaffPermission(staff, "admin:content:manage");
  const data = courseMetaSchema.parse(input);
  const course = await getCourseForAdmin(staff, id);
  if (data.status === "PUBLISHED" && !course.modules.some((m) => m.lessons.length > 0)) throw new AcademyError("Add at least one lesson before publishing.");
  const reviewed = data.reviewedByName && data.reviewedByName !== course.reviewedByName;
  await db.$transaction(async (tx) => {
    await tx.course.update({ where: { id }, data: { ...data, reviewedByName: data.reviewedByName ?? null, reviewedAt: reviewed ? new Date() : data.reviewedByName ? course.reviewedAt : null } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.course.update", targetType: "course", targetId: id, metadata: { status: data.status, reviewedBy: data.reviewedByName ?? null } }, tx);
  });
}

export const lessonSchema = z.object({ title: z.string().trim().min(2).max(160), body: z.string().trim().min(10).max(20000) });

export async function saveLesson(staff: StaffContext, input: { moduleId: string; lessonId?: string } & z.input<typeof lessonSchema>) {
  assertStaffPermission(staff, "admin:content:manage");
  const data = lessonSchema.parse(input);
  const mod = await db.courseModule.findUnique({ where: { id: input.moduleId } });
  if (!mod) throw new NotFoundError("Module");
  await db.$transaction(async (tx) => {
    let id = input.lessonId;
    if (id) {
      const l = await tx.lesson.findFirst({ where: { id, moduleId: mod.id } });
      if (!l) throw new NotFoundError("Lesson");
      await tx.lesson.update({ where: { id }, data });
    } else {
      const count = await tx.lesson.count({ where: { moduleId: mod.id } });
      id = (await tx.lesson.create({ data: { ...data, moduleId: mod.id, sortOrder: count } })).id;
    }
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: input.lessonId ? "admin.lesson.update" : "admin.lesson.create", targetType: "lesson", targetId: id, metadata: { courseId: mod.courseId } }, tx);
  });
}

export async function addModule(staff: StaffContext, courseId: string, title: string) {
  assertStaffPermission(staff, "admin:content:manage");
  const t = z.string().trim().min(2).max(160).parse(title);
  await db.$transaction(async (tx) => {
    const count = await tx.courseModule.count({ where: { courseId } });
    const m = await tx.courseModule.create({ data: { courseId, title: t, sortOrder: count } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.module.create", targetType: "course_module", targetId: m.id, metadata: { courseId } }, tx);
  });
}

export async function saveQuiz(staff: StaffContext, input: { moduleId: string; title: string; passingScore: number; questionsJson: string }) {
  assertStaffPermission(staff, "admin:content:manage");
  let parsed: unknown;
  try { parsed = JSON.parse(input.questionsJson); } catch { throw new AcademyError("Questions must be valid JSON."); }
  const questions = questionsSchema.parse(parsed);
  const title = z.string().trim().min(2).max(160).parse(input.title);
  const passingScore = z.coerce.number().int().min(1).max(100).parse(input.passingScore);
  const mod = await db.courseModule.findUnique({ where: { id: input.moduleId }, include: { quizzes: true } });
  if (!mod) throw new NotFoundError("Module");
  await db.$transaction(async (tx) => {
    const existing = mod.quizzes[0];
    const q = existing
      ? await tx.quiz.update({ where: { id: existing.id }, data: { title, passingScore, questions } })
      : await tx.quiz.create({ data: { moduleId: mod.id, title, passingScore, questions } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.quiz.save", targetType: "quiz", targetId: q.id, metadata: { courseId: mod.courseId, questions: questions.length } }, tx);
  });
}
