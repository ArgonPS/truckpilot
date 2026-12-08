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
  const plans = [
    {
      key: "starter", name: "Starter", tagline: "For owner-operators getting organized", monthlyPriceCents: 2900, annualPriceCents: 29000, sortOrder: 1,
      extraVehicleCents: 900, extraDriverCents: 500, isPurchasable: true, highlight: false,
      featureBullets: ["Personalized compliance dashboard", "DOT company monitoring", "Automated renewal reminders", "Digital document storage", "Driver and vehicle management", "Compliance education academy", "Basic compliance checklist", "Email support"],
      entitlements: ["feature.dashboard", "feature.dot_monitoring", "feature.reminders", "feature.documents", "feature.fleet", "feature.academy", "feature.checklist", "support.email"],
    },
    {
      key: "professional", name: "Professional", tagline: "For growing fleets that want audit-ready records", monthlyPriceCents: 7900, annualPriceCents: 79000, sortOrder: 2,
      extraVehicleCents: 900, extraDriverCents: 500, isPurchasable: true, highlight: true,
      featureBullets: ["Everything in Starter", "Advanced compliance monitoring", "Driver qualification file management", "Audit preparation tools", "Monthly compliance reports", "Document expiration detection", "Advanced document templates", "Compliance review requests", "Priority support"],
      entitlements: ["feature.dashboard", "feature.dot_monitoring", "feature.reminders", "feature.documents", "feature.fleet", "feature.academy", "feature.checklist", "feature.dq_files", "feature.audit_center", "feature.monthly_reports", "feature.expiration_detection", "feature.templates_advanced", "feature.review_requests", "support.priority"],
    },
    {
      key: "managed", name: "Managed", tagline: "A compliance specialist in your corner", monthlyPriceCents: 14900, annualPriceCents: 149000, sortOrder: 3,
      extraVehicleCents: 900, extraDriverCents: 500,
      // Not purchasable until specialists and authorized partners are in place (spec §4, §28).
      isPurchasable: false, highlight: false,
      featureBullets: ["Everything in Professional", "Assigned compliance specialist", "Manual document reviews", "Filing assistance", "Personalized compliance recommendations", "Mock safety audit preparation", "Priority phone and email support", "Access to relevant partner services"],
      entitlements: ["feature.dashboard", "feature.dot_monitoring", "feature.reminders", "feature.documents", "feature.fleet", "feature.academy", "feature.checklist", "feature.dq_files", "feature.audit_center", "feature.monthly_reports", "feature.expiration_detection", "feature.templates_advanced", "feature.review_requests", "feature.specialist", "feature.manual_reviews", "feature.filing_assistance", "feature.mock_audit", "support.phone"],
    },
  ];
  for (const { entitlements, ...p } of plans) {
    const plan = await db.subscriptionPlan.upsert({ where: { key: p.key }, update: {}, create: { ...p, includedVehicles: 1, includedDrivers: 1 } });
    for (const key of entitlements) {
      await db.planEntitlement.upsert({ where: { planId_key: { planId: plan.id, key } }, update: {}, create: { planId: plan.id, key } });
    }
  }
}

async function seedServices() {
  const common = { availability: "COMING_SOON" as const };
  const services: Prisma.ServiceCreateInput[] = [
    {
      slug: "new-carrier-onboarding", name: "New carrier compliance onboarding", priceCents: 29900, sortOrder: 1, isRegulated: false,
      summary: "A guided setup of your compliance records, checklist and reminders for a newly registered carrier.",
      description: "We review the information you provide, help you organize the records a new carrier typically needs, and set up your TruckPilot checklist and reminders. This is an organizational service; we do not file with any agency on your behalf as part of this package.",
      requiredDocuments: ["USDOT registration confirmation", "Insurance certificate", "Driver licenses"], deliverables: ["Configured compliance checklist", "Document organization review", "Onboarding call summary"],
      processingEstimate: "Typically 5–7 business days after all information is received", refundTerms: "Full refund if cancelled before work begins. Partial refunds after work begins are at our discretion based on work completed.",
    },
    {
      slug: "mcs-150-update-assistance", name: "MCS-150 update assistance", priceCents: 5900, sortOrder: 2, isRegulated: true,
      summary: "Help preparing your biennial or change-of-information MCS-150 update.",
      description: "We help you gather and check the information needed for your MCS-150 update. Our fee is for preparation assistance only.",
      governmentFeeNote: "FMCSA does not currently charge a fee for MCS-150 updates. Our fee is a private service fee.",
      freeOfficialAlternative: "You can update your MCS-150 directly with FMCSA online at no cost.",
      requiredDocuments: ["Current mileage and fleet counts", "USDOT PIN or Login.gov access"], deliverables: ["Prepared update information", "Confirmation guidance"],
      processingEstimate: "Typically 2–3 business days", refundTerms: "Full refund if cancelled before preparation begins.",
    },
    {
      slug: "ucr-registration-assistance", name: "UCR registration assistance", priceCents: 5900, sortOrder: 3, isRegulated: true,
      summary: "Help determining your UCR fee bracket and completing annual registration.",
      description: "We help you prepare your Unified Carrier Registration. Official UCR fees are set by the UCR Board, are separate from our fee, and are paid at cost.",
      governmentFeeNote: "Official UCR fees vary by fleet size and are paid separately, at cost, in addition to our service fee.",
      freeOfficialAlternative: "You can register directly through the official UCR system and pay only the official fee.",
      requiredDocuments: ["Fleet size (power units)", "USDOT number"], deliverables: ["Fee bracket confirmation", "Registration guidance"],
      processingEstimate: "Typically 1–3 business days", refundTerms: "Service fee refundable before preparation begins. Official fees follow the UCR program's policies.",
    },
    {
      slug: "safety-audit-preparation", name: "Safety audit preparation", priceCents: 29900, sortOrder: 4, isRegulated: false,
      summary: "A structured review of the records typically requested in a new entrant safety audit.",
      description: "We walk through your driver, vehicle, hours-of-service, drug and alcohol, and insurance records against an audit-readiness checklist and point out gaps. We cannot guarantee the outcome of any official audit.",
      requiredDocuments: ["Driver qualification files", "Maintenance records", "Hours-of-service records", "Drug and alcohol program records"], deliverables: ["Readiness checklist results", "List of potential gaps", "Preparation call"],
      processingEstimate: "Typically 5–10 business days", refundTerms: "Full refund if cancelled before the review begins.",
    },
    {
      slug: "dq-file-setup", name: "Driver qualification file setup", priceCents: 14900, sortOrder: 5, isRegulated: false,
      summary: "Organize a driver qualification file per driver with a checklist and expiration tracking.",
      description: "We help you organize each driver's qualification file in TruckPilot and set up expiration reminders.",
      requiredDocuments: ["Driver application", "License copy", "Medical certificate", "MVR"], deliverables: ["Organized DQ file per driver", "Expiration reminders configured"],
      processingEstimate: "Typically 3–5 business days per driver", refundTerms: "Full refund if cancelled before setup begins.",
    },
    {
      slug: "ifta-filing-assistance", name: "IFTA filing assistance", priceCents: 7900, sortOrder: 6, isRegulated: true,
      summary: "Help preparing your quarterly IFTA return from your mileage and fuel records.",
      description: "We help you prepare quarterly IFTA return information. Any taxes due are paid to your base jurisdiction and are separate from our fee.",
      governmentFeeNote: "Fuel taxes owed are paid to your base jurisdiction and are not included in our fee.",
      freeOfficialAlternative: "You can file IFTA returns directly with your base jurisdiction.",
      requiredDocuments: ["Miles by jurisdiction", "Fuel receipts"], deliverables: ["Prepared return worksheet"],
      processingEstimate: "Typically 3–5 business days", refundTerms: "Full refund if cancelled before preparation begins.",
    },
    {
      slug: "compliance-review", name: "Comprehensive compliance review", priceCents: 19900, sortOrder: 7, isRegulated: false,
      summary: "A specialist review of your records with a written list of recommendations.",
      description: "A qualified reviewer looks over the records you share and provides recommendations. This is not legal advice and does not certify compliance.",
      requiredDocuments: ["Records you want reviewed"], deliverables: ["Written recommendations"],
      processingEstimate: "Typically 7–10 business days", refundTerms: "Full refund if cancelled before the review begins.",
    },
    {
      slug: "compliance-training-package", name: "Compliance training package", priceCents: 9900, sortOrder: 8, isRegulated: false,
      summary: "Guided access to academy courses for your team with completion tracking.",
      description: "Course access and completion tracking for your drivers and managers. Completion certificates are issued by TruckPilot and are not government accreditation.",
      requiredDocuments: [], deliverables: ["Course access", "Completion certificates"],
      processingEstimate: "Immediate access after purchase", refundTerms: "Refundable within 14 days if no course has been started.",
    },
  ];
  for (const s of services) {
    await db.service.upsert({ where: { slug: s.slug }, update: {}, create: { ...common, ...s } });
  }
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
      ["general", `Is TruckPilot a government agency?`, `No. TruckPilot is an independent private company. We are not affiliated with or endorsed by the DOT, FMCSA or any government agency. Many registrations and updates can be completed directly with the agency, often at no cost.`],
      ["general", "Who is TruckPilot for?", "Owner-operators, new trucking companies and small to mid-sized fleets that want one place to track DOT-related obligations, documents, drivers and vehicles."],
      ["general", "Does TruckPilot guarantee I will pass a safety audit?", "No. TruckPilot helps you organize records and track tasks. No software or service can guarantee the outcome of an official audit or inspection."],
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
      slug: "what-is-a-driver-qualification-file", title: "What is a driver qualification file?", authorName: "TruckPilot Editorial",
      excerpt: "A plain-English overview of the records motor carriers keep for each driver, and how to stay organized.",
      body: "Sample content for development. Requires professional review before publication.\n\nMotor carriers are generally required to maintain a driver qualification (DQ) file for each driver they employ (see 49 CFR 391.51). A DQ file typically includes items such as the driver's application for employment, motor vehicle record inquiries, road test or equivalent, and medical examiner's certificate.\n\nWhich items apply to your operation depends on your circumstances. Always confirm current requirements with FMCSA or a qualified professional.",
    },
    {
      slug: "understanding-your-usdot-number", title: "Understanding your USDOT number", authorName: "TruckPilot Editorial",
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
  ];
  for (const [i, p] of partners.entries()) {
    await db.affiliatePartner.upsert({
      where: { slug: p.slug }, update: {},
      create: {
        ...p, sortOrder: i, status: "DRAFT", description: "Placeholder partner for development. Replace with a contracted partner before publishing.",
        applicationUrl: "https://example.com/apply", disclosure: "TruckPilot may receive compensation if you apply through this link. We never share your information without your permission.",
      },
    });
  }
  for (const c of COURSES) {
    await db.course.upsert({ where: { slug: c.slug }, update: {}, create: { ...c, status: "DRAFT" } });
  }
  await db.systemSetting.upsert({ where: { key: "payments.live_mode_enabled" }, update: {}, create: { key: "payments.live_mode_enabled", value: false, description: "Second gate (with PAYMENTS_LIVE_MODE env) before any live charge." } });
  await db.systemSetting.upsert({ where: { key: "reminders.default_days" }, update: {}, create: { key: "reminders.default_days", value: [90, 60, 30, 14, 7, 1, 0, -1], description: "Default reminder schedule (days before due; negative = after)." } });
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
  const spec = await upsertUser("specialist@example.com", "Quinn Specialist", "COMPLIANCE_SPECIALIST");
  await db.specialist.upsert({ where: { userId: spec.id }, update: {}, create: { userId: spec.id, title: "Compliance specialist (demo)", isAccepting: false } });
  if ((await db.announcement.count()) === 0) {
    await db.announcement.create({ data: { title: "Welcome to TruckPilot", body: "This is a development environment with synthetic data. Carrier records marked TEST DATA are not real." } });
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
  specialist@example.com   Compliance specialist\n`);
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
