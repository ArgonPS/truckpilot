/**
 * Synthetic seed data. Contains NO real customer information: emails use example.com,
 * USDOT numbers are fictitious (1000001–1000005) and match the mock FMCSA provider.
 *
 *   pnpm db:seed            reference data + demo tenants
 *   SEED_DEMO=false pnpm db:seed   reference data only (staging/production bootstrap)
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { DEFAULT_ROLE_GRANTS, ORG_PERMISSIONS, PLATFORM_PERMISSIONS } from "../src/server/auth/permissions";
import { CATEGORIES, CANDIDATE_RULES } from "./seed-data/rules";
import { DEFAULT_ASSESSMENT_TOPICS } from "./seed-data/assessment-topics";
import { DEFAULT_EMAIL_TEMPLATES } from "../src/server/notifications/default-templates";
import { COURSES } from "./seed-data/courses";
import { ACADEMY_COURSES } from "./seed-data/academy";
import { DOCUMENT_TEMPLATES } from "./seed-data/templates";
import { KNOWLEDGE_ARTICLES } from "./seed-data/knowledge";
import { FEATURE_CATALOG } from "../src/config/features";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const DEMO_PASSWORD = "DemoPass!2026";

async function seedRbac() {
  for (const [key, description] of Object.entries(ORG_PERMISSIONS)) {
    await db.permission.upsert({ where: { key }, update: { description }, create: { key, description, scope: "ORGANIZATION" } });
  }
  for (const [key, description] of Object.entries(PLATFORM_PERMISSIONS)) {
    await db.permission.upsert({ where: { key }, update: { description }, create: { key, description, scope: "PLATFORM" } });
  }
  const perms = new Map((await db.permission.findMany()).map((p) => [p.key, p.id]));
  for (const [key, def] of Object.entries(DEFAULT_ROLE_GRANTS)) {
    const role = await db.role.upsert({
      where: { key },
      update: { name: def.name, description: def.description },
      create: { key, name: def.name, description: def.description, scope: key.startsWith("org.") ? "ORGANIZATION" : "PLATFORM" },
    });
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({ data: def.permissions.map((p) => ({ roleId: role.id, permissionId: perms.get(p)! })) });
  }
}

async function seedPlans() {
  // One public subscription. Prices and limits are defaults: Admin → Plans can change them.
  // Starter and Professional stay in the database so existing subscriptions keep their agreements.
  const shared = FEATURE_CATALOG.map((f) => f.key).filter((k) => k !== "support.priority");
  const plans = [
    {
      key: "truckpilot", name: "TruckPilot Pro", tagline: "One subscription for the whole platform", monthlyPriceCents: 2900, annualPriceCents: null as number | null, sortOrder: 0,
      includedVehicles: 1, includedDrivers: 2, extraVehicleCents: 0, extraDriverCents: 0, maxVehicles: 1, maxDrivers: 2,
      isPurchasable: true, isVisible: true, highlight: true,
      entitlements: shared,
    },
    {
      key: "starter", name: "Starter", tagline: "Kept for existing subscriptions", monthlyPriceCents: 2900, annualPriceCents: 29000, sortOrder: 1,
      includedVehicles: 1, includedDrivers: 1, extraVehicleCents: 900, extraDriverCents: 500, maxVehicles: null as number | null, maxDrivers: null as number | null,
      isPurchasable: false, isVisible: false, highlight: false,
      entitlements: shared,
    },
    {
      key: "professional", name: "Professional", tagline: "Kept for existing subscriptions", monthlyPriceCents: 7900, annualPriceCents: 79000, sortOrder: 2,
      includedVehicles: 1, includedDrivers: 1, extraVehicleCents: 900, extraDriverCents: 500, maxVehicles: null, maxDrivers: null,
      isPurchasable: false, isVisible: false, highlight: false,
      entitlements: [...shared, "support.priority"],
    },
  ];
  const catalog = new Set(FEATURE_CATALOG.map((f) => f.key));
  for (const { entitlements, ...p } of plans) {
    const plan = await db.subscriptionPlan.upsert({
      where: { key: p.key },
      update: { isPurchasable: p.isPurchasable, isVisible: p.isVisible, highlight: p.highlight, featureBullets: [] },
      create: { ...p, featureBullets: [] },
    });
    await db.planEntitlement.deleteMany({ where: { planId: plan.id, key: { startsWith: "feature.", notIn: [...catalog] } } });
    for (const key of entitlements) {
      await db.planEntitlement.upsert({ where: { planId_key: { planId: plan.id, key } }, update: {}, create: { planId: plan.id, key } });
    }
  }
  // The Managed plan (assigned specialists) is discontinued: TruckPilot Pro is fully self-service.
  const managed = await db.subscriptionPlan.findUnique({ where: { key: "managed" }, include: { _count: { select: { subscriptions: true } } } });
  if (managed && managed._count.subscriptions === 0) await db.subscriptionPlan.delete({ where: { id: managed.id } });
  else if (managed) await db.subscriptionPlan.update({ where: { id: managed.id }, data: { isPurchasable: false, isVisible: false } });
}

async function seedServices() {
  // TruckPilot Pro is self-service software: the human-delivered services catalogue from Phase 1
  // (filing help, reviews, setup) is discontinued. Existing rows are kept for history but disabled.
  await db.service.updateMany({ data: { availability: "DISABLED" } });
}

async function seedRules() {
  for (const [i, c] of CATEGORIES.entries()) {
    await db.complianceCategory.upsert({ where: { key: c.key }, update: { name: c.name }, create: { ...c, sortOrder: i } });
  }
  const cats = new Map((await db.complianceCategory.findMany()).map((c) => [c.key, c.id]));
  for (const r of CANDIDATE_RULES) {
    const existing = await db.complianceRule.findUnique({ where: { key: r.key } });
    if (existing) continue;
    const rule = await db.complianceRule.create({ data: { key: r.key, categoryId: cats.get(r.category)!, isActive: false } });
    const v = await db.complianceRuleVersion.create({
      data: {
        ruleId: rule.id, version: 1, title: r.title, description: r.description, subjectType: r.subjectType,
        applicability: r.applicability as Prisma.InputJsonValue, deadlineLogic: r.deadlineLogic as Prisma.InputJsonValue,
        recurrence: (r.recurrence ?? undefined) as Prisma.InputJsonValue | undefined, requiredEvidence: r.requiredEvidence,
        sourceCitation: r.citation, sourceUrl: r.sourceUrl, effectiveDate: new Date("2025-01-01"),
        reviewStatus: "PENDING_PROFESSIONAL_REVIEW", changeNote: "Initial candidate rule. Requires professional validation before activation.",
      },
    });
    await db.complianceRule.update({ where: { id: rule.id }, data: { currentVersionId: v.id } });
  }
}

async function seedContent() {
  if ((await db.faq.count()) === 0) {
    const faqs: [string, string, string][] = [
      ["general", `Is TruckPilot Pro a government agency?`, `No. TruckPilot Pro is an independent private company. We are not affiliated with or endorsed by the DOT, FMCSA or any government agency. Many registrations and updates can be completed directly with the agency, often at no cost.`],
      ["general", "Who is TruckPilot Pro for?", "Owner-operators, new trucking companies and small to mid-sized fleets that want one place to track DOT-related obligations, documents, drivers and vehicles."],
      ["general", "Does TruckPilot Pro guarantee I will pass a safety audit?", "No. TruckPilot Pro helps you organize records and track tasks. No software or service can guarantee the outcome of an official audit or inspection."],
      ["assessment", "What does the free compliance assessment include?", "A preliminary, personalized list of obligations that may apply to your operation, based on public FMCSA data and your answers. Each item shows whether it came from a public record, from you, or needs professional review."],
      ["assessment", "Where does the carrier information come from?", "From public FMCSA data sources. We show the date the information was retrieved. Missing public data is shown as unavailable, never as a violation."],
      ["billing", "Can I cancel anytime?", "Yes. You can cancel from your billing page. Your plan stays active until the end of the current billing period, and you will not be charged again."],
      ["billing", "Are government fees included in service prices?", "No. Our service prices are private service fees. Any official government fees are shown separately and paid at cost."],
      ["security", "How are my documents stored?", "Documents are stored in private, encrypted cloud storage. They are never available at a public URL, and downloads use short-lived links for authorized users only."],
    ];
    await db.faq.createMany({ data: faqs.map(([topic, question, answer], sortOrder) => ({ topic, question, answer, sortOrder })) });
  }
  const posts = [
    {
      slug: "what-is-a-driver-qualification-file", title: "What is a driver qualification file?", authorName: "TruckPilot Pro Editorial",
      excerpt: "A plain-English overview of the records motor carriers keep for each driver, and how to stay organized.",
      body: "Sample content for development. Requires professional review before publication.\n\nMotor carriers are generally required to maintain a driver qualification (DQ) file for each driver they employ (see 49 CFR 391.51). A DQ file typically includes items such as the driver's application for employment, motor vehicle record inquiries, road test or equivalent, and medical examiner's certificate.\n\nWhich items apply to your operation depends on your circumstances. Always confirm current requirements with FMCSA or a qualified professional.",
    },
    {
      slug: "understanding-your-usdot-number", title: "Understanding your USDOT number", authorName: "TruckPilot Pro Editorial",
      excerpt: "What a USDOT number identifies, where its public information comes from, and how to keep it up to date.",
      body: "Sample content for development. Requires professional review before publication.\n\nA USDOT number identifies a motor carrier in FMCSA's systems. Public information associated with it can be viewed through FMCSA's SAFER system. Carriers update their registration information through the MCS-150 form, which FMCSA lets carriers file online at no cost.",
    },
  ];
  for (const p of posts) {
    await db.blogPost.upsert({ where: { slug: p.slug }, update: {}, create: { ...p, status: "PUBLISHED", publishedAt: new Date("2026-11-01") } });
  }
  const partners = [
    { slug: "sample-insurance-partner", name: "Sample Insurance Partner", category: "Commercial trucking insurance", requiresLicensedReferral: true },
    { slug: "sample-factoring-partner", name: "Sample Factoring Partner", category: "Freight factoring", requiresLicensedReferral: false },
    { slug: "sample-eld-partner", name: "Sample ELD Partner", category: "Electronic logging devices", requiresLicensedReferral: false },
    { slug: "sample-fuel-card-partner", name: "Sample Fuel Card Partner", category: "Fuel cards", requiresLicensedReferral: false },
    { slug: "sample-drug-testing-partner", name: "Sample Drug Testing Partner", category: "Drug and alcohol testing", requiresLicensedReferral: false },
  ];
  for (const [i, p] of partners.entries()) {
    await db.affiliatePartner.upsert({
      where: { slug: p.slug }, update: {},
      create: {
        ...p, sortOrder: i, status: "DRAFT", description: "Placeholder partner for development. Replace with a contracted partner before publishing.",
        applicationUrl: "https://example.com/apply", disclosure: "TruckPilot Pro may receive compensation if you apply through this link. We never share your information without your permission.",
      },
    });
  }
  for (const c of COURSES) {
    await db.course.upsert({ where: { slug: c.slug }, update: {}, create: { ...c, status: "DRAFT" } });
  }
  await seedAcademy();
  await seedTemplates();
  await seedKnowledge();
  await db.systemSetting.upsert({ where: { key: "payments.live_mode_enabled" }, update: {}, create: { key: "payments.live_mode_enabled", value: false, description: "Second gate (with PAYMENTS_LIVE_MODE env) before any live charge." } });
  await db.systemSetting.upsert({ where: { key: "reminders.default_days" }, update: {}, create: { key: "reminders.default_days", value: [90, 60, 30, 14, 7, 1, 0, -1], description: "Default reminder schedule (days before due; negative = after)." } });
}

/** Starter academy content. Fills a course only while it has no modules, so admin edits are kept. */
/** Product help articles, seeded once (admin edits are kept). */
async function seedKnowledge() {
  for (const a of KNOWLEDGE_ARTICLES) {
    await db.knowledgeArticle.upsert({ where: { slug: a.slug }, update: {}, create: { ...a, kind: "PRODUCT", status: "PUBLISHED" } });
  }
}

/** Seeds generic templates once; later edits in the admin are never overwritten. */
async function seedTemplates() {
  for (const t of DOCUMENT_TEMPLATES) {
    await db.documentTemplate.upsert({
      where: { key: t.key },
      update: {},
      create: { key: t.key, title: t.title, summary: t.summary, category: t.category, sortOrder: t.sortOrder, status: "PUBLISHED", body: t.body as unknown as Prisma.InputJsonValue },
    });
  }
}

async function seedAcademy() {
  for (const [i, c] of ACADEMY_COURSES.entries()) {
    const meta = { title: c.title, summary: c.summary, level: c.level, estimatedMinutes: c.estimatedMinutes, audience: c.audience, sources: c.sources, sortOrder: i };
    const course = await db.course.upsert({ where: { slug: c.slug }, update: {}, create: { slug: c.slug, categoryNumber: 100 + i, ...meta, status: "PUBLISHED" } });
    if ((await db.courseModule.count({ where: { courseId: course.id } })) > 0) continue;
    await db.course.update({ where: { id: course.id }, data: { ...meta, status: "PUBLISHED" } });
    for (const [mi, m] of c.modules.entries()) {
      const mod = await db.courseModule.create({ data: { courseId: course.id, title: m.title, sortOrder: mi } });
      await db.lesson.createMany({ data: m.lessons.map((l, li) => ({ moduleId: mod.id, title: l.title, body: l.body, sortOrder: li })) });
      if (m.quiz) await db.quiz.create({ data: { moduleId: mod.id, title: m.quiz.title, passingScore: m.quiz.passingScore, questions: m.quiz.questions } });
    }
  }
  const suspicion = await db.course.upsert({
    where: { slug: "reasonable-suspicion-supervisor" },
    update: {},
    create: {
      slug: "reasonable-suspicion-supervisor",
      title: "Reasonable-suspicion supervisor training (draft)",
      summary: "Draft lessons for supervisors. This course is not qualifying regulatory training until a qualified reviewer publishes it.",
      categoryNumber: 382, status: "DRAFT", level: "supervisor", estimatedMinutes: 60, audience: "supervisors",
      sources: ["49 CFR 382.603 (candidate citation; not activated)"],
    },
  });
  if ((await db.courseModule.count({ where: { courseId: suspicion.id } })) === 0) {
    const mod = await db.courseModule.create({ data: { courseId: suspicion.id, title: "Draft module", sortOrder: 0 } });
    await db.lesson.create({
      data: {
        moduleId: mod.id, title: "This course is not yet qualifying training", sortOrder: 0,
        body: "This draft explains how a supervisor training record will be tracked: lessons, time, a quiz, and a completion record. It does not meet a mandatory training requirement, and it is not accredited. It stays unpublished to customers until a qualified reviewer checks the content, the duration, and the completion rule.",
      },
    });
    await db.quiz.create({
      data: {
        moduleId: mod.id, title: "Draft check", passingScore: 100,
        questions: [{ id: "q1", prompt: "Is this draft qualifying regulatory training?", options: ["No, not until a reviewer publishes it", "Yes"], correctIndex: 0, explanation: "The course stays a draft until a qualified reviewer publishes it." }],
      },
    });
  }
}

// ── Demo tenants ─────────────────────────────────────────────────────

async function upsertUser(email: string, name: string, platformRole: Prisma.UserCreateInput["platformRole"] = "NONE") {
  const user = await db.user.upsert({ where: { email }, update: {}, create: { email, name, emailVerified: true, platformRole } });
  const hasPassword = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" } });
  if (!hasPassword) {
    await db.account.create({ data: { userId: user.id, accountId: user.id, providerId: "credential", password: await hashPassword(DEMO_PASSWORD) } });
  }
  return user;
}

const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000);

async function seedDemoOrg(opts: { name: string; slug: string; usdot: string; ownerEmail: string; ownerName: string; planKey: string }) {
  const existing = await db.organization.findUnique({ where: { slug: opts.slug } });
  if (existing) return existing;
  const owner = await upsertUser(opts.ownerEmail, opts.ownerName);
  const roles = new Map((await db.role.findMany()).map((r) => [r.key, r.id]));
  const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { key: opts.planKey } });
  const org = await db.organization.create({
    data: {
      name: opts.name, slug: opts.slug, usdotNumber: opts.usdot, status: "ACTIVE", city: "Springfield", state: "IL",
      members: { create: { userId: owner.id, roleId: roles.get("org.owner")! } },
      carrierProfile: {
        create: {
          usdotNumber: opts.usdot, legalName: opts.name, carrierOperation: "INTERSTATE", powerUnits: 3, driverCount: 3,
          operatingAuthorityStatus: "Authorized for Property (TEST DATA)", lastSyncSource: "mock", lastSyncedAt: new Date(),
          fieldProvenance: { legalName: "PUBLIC_RECORD", powerUnits: "PUBLIC_RECORD", carrierOperation: "CUSTOMER_PROVIDED" },
        },
      },
      subscriptions: {
        create: { planId: plan.id, status: "ACTIVE", interval: "MONTH", unitPriceCents: plan.monthlyPriceCents, extraVehicles: 2, currentPeriodStart: daysFromNow(-10), currentPeriodEnd: daysFromNow(20) },
      },
    },
  });
  const drivers = await Promise.all(
    [["Alex", "Rivera", 400, 200], ["Jordan", "Lee", 25, 12], ["Sam", "Patel", 300, -3]].map(([first, last, lic, med]) =>
      db.driver.create({
        data: {
          organizationId: org.id, firstName: String(first), lastName: String(last), email: `${String(first).toLowerCase()}.${opts.slug}@example.com`,
          licenseClass: "A", licenseJurisdiction: "IL", licenseExpiresOn: daysFromNow(Number(lic)), medicalCertExpiresOn: daysFromNow(Number(med)),
          employmentStartDate: daysFromNow(-500), qualificationFileStatus: "incomplete",
        },
      }),
    ),
  );
  const vehicles = await Promise.all(
    [["101", "Freightliner", "Cascadia", 2021], ["102", "Volvo", "VNL 760", 2020], ["T-1", "Utility", "3000R", 2019]].map(([unit, make, model, year], i) =>
      db.vehicle.create({
        data: {
          organizationId: org.id, unitNumber: String(unit), make: String(make), model: String(model), year: Number(year), type: i === 2 ? "TRAILER" : "TRACTOR",
          vin: `TESTVIN${opts.usdot}${i}`.padEnd(17, "0").slice(0, 17), registrationJurisdiction: "IL", licensePlate: `TEST${i}${opts.usdot.slice(-2)}`,
          registrationExpiresOn: daysFromNow(60 + i * 30), inspectionExpiresOn: daysFromNow(i === 1 ? 9 : 200), insuranceExpiresOn: daysFromNow(120),
        },
      }),
    ),
  );
  await db.driverVehicleAssignment.create({ data: { organizationId: org.id, driverId: drivers[0].id, vehicleId: vehicles[0].id } });
  // Reminders for the dates above are generated by the task engine (see syncAllOrganizations below).
  // These are examples of customer-created tasks, which is how tasks exist while every rule is inactive.
  const tasks: Prisma.ComplianceTaskCreateManyInput[] = [
    { organizationId: org.id, source: "custom", sourceRef: `seed-profile-${opts.slug}`, title: "Confirm your company information", status: "COMPLETED", completedAt: daysFromNow(-5), occurrenceKey: `custom:seed-profile-${opts.slug}:once`, createdById: owner.id },
    { organizationId: org.id, source: "custom", sourceRef: `seed-coi-${opts.slug}`, title: "Ask the insurance agent for an updated certificate", status: "NOT_STARTED", dueOn: daysFromNow(14), occurrenceKey: `custom:seed-coi-${opts.slug}:once`, createdById: owner.id },
    { organizationId: org.id, source: "custom", sourceRef: `seed-pm-${opts.slug}`, subjectType: "VEHICLE", vehicleId: vehicles[0].id, title: "Quarterly preventive maintenance, unit 101", status: "NOT_STARTED", dueOn: daysFromNow(21), recurrence: { every: { months: 3 } }, occurrenceKey: `custom:seed-pm-${opts.slug}:${daysFromNow(21).toISOString().slice(0, 10)}`, createdById: owner.id },
  ];
  await db.complianceTask.createMany({ data: tasks });
  await db.document.create({
    data: { organizationId: org.id, driverId: drivers[0].id, category: "CDL", title: "CDL - Alex Rivera (sample, no file)", description: "Synthetic demo record with no file attached.", status: "ACTIVE", expiresOn: daysFromNow(400), uploadedById: owner.id },
  });
  await db.auditLog.create({ data: { actorId: owner.id, organizationId: org.id, action: "org.create", targetType: "organization", targetId: org.id } });
  return org;
}

async function seedDemo() {
  const orgA = await seedDemoOrg({ name: "Example Freight Lines LLC", slug: "example-freight", usdot: "1000001", ownerEmail: "owner@example.com", ownerName: "Morgan Example", planKey: "professional" });
  await seedDemoOrg({ name: "Sample Regional Transport Inc", slug: "sample-regional", usdot: "1000003", ownerEmail: "owner2@example.com", ownerName: "Casey Sample", planKey: "starter" });

  const roles = new Map((await db.role.findMany()).map((r) => [r.key, r.id]));
  const fm = await upsertUser("fleet@example.com", "Riley Fleetmanager");
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: orgA.id, userId: fm.id } }, update: {},
    create: { organizationId: orgA.id, userId: fm.id, roleId: roles.get("org.fleet_manager")! },
  });
  await upsertUser("admin@example.com", "Avery Admin", "SUPER_ADMIN");
  await upsertUser("support@example.com", "Sky Support", "SUPPORT_AGENT");
  await upsertUser("reviewer@example.com", "Quinn Reviewer", "COMPLIANCE_SPECIALIST"); // content reviewer role
  if ((await db.announcement.count()) === 0) {
    await db.announcement.create({ data: { title: "Welcome to TruckPilot Pro", body: "This is a development environment with synthetic data. Carrier records marked TEST DATA are not real." } });
  }
}

async function seedPhase2Config() {
  const settings: [string, Prisma.InputJsonValue, string][] = [
    ["assessment.topic_map", DEFAULT_ASSESSMENT_TOPICS as unknown as Prisma.InputJsonValue, "Preliminary, informational topics shown on assessment results (not compliance rules)."],
  ];
  for (const [key, value, description] of settings) {
    await db.systemSetting.upsert({ where: { key }, update: {}, create: { key, value, description } });
  }
  for (const [key, t] of Object.entries(DEFAULT_EMAIL_TEMPLATES)) {
    await db.emailTemplate.upsert({ where: { key }, update: {}, create: { key, subject: t.subject, bodyText: t.bodyText } });
  }
}

async function main() {
  await seedRbac();
  await seedPlans();
  await seedServices();
  await seedRules();
  await seedContent();
  await seedPhase2Config();
  if (process.env.SEED_DEMO !== "false") {
    await seedDemo();
    // Generate record-based reminders for the demo data (idempotent). The seed runs with the
    // react-server condition so server-only modules can be imported here.
    const { syncOrganizationTasks } = await import("../src/server/compliance/engine");
    for (const o of await db.organization.findMany({ select: { id: true } })) await syncOrganizationTasks(o.id);
    console.log(`\nSeeded demo accounts (password: ${DEMO_PASSWORD}) — local development only:
  owner@example.com        Owner, Example Freight Lines (Professional)
  fleet@example.com        Fleet manager, Example Freight Lines
  owner2@example.com       Owner, Sample Regional Transport (Starter)
  admin@example.com        Super administrator
  support@example.com      Support agent
  reviewer@example.com     Content reviewer (courses, articles)\n`);
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
