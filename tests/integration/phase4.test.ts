import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { db } from "@/server/db/client";
import { __setStorageForTests, type StorageProvider } from "@/server/providers/storage";
import { __setScannerForTests, type MalwareScanner } from "@/server/providers/scanning";
import { __setPaymentProviderForTests } from "@/server/providers/payments";
import { setAiProviderForTests, type AiProvider } from "@/server/providers/ai";
import { AuthorizationError, loadTenantContext, type TenantContext } from "@/server/auth/session";
import { uploadDocument, deleteDocument } from "@/server/modules/documents";
import { createDriver, createVehicle, listDrivers } from "@/server/modules/fleet";
import { assignCourse, completeLesson, getCourse, submitQuiz, verifyCertificate } from "@/server/modules/academy";
import { createAuditPrep, generateAuditPackage, getAuditPrep, setItemOverride, linkItemDocument, AuditPrepError } from "@/server/modules/audit-prep";
import { downloadTemplate, saveTemplate } from "@/server/modules/templates";
import { hashSecret, listVisiblePartners, recordClick, recordPostback, savePartner, PartnerError } from "@/server/modules/partners";
import { confirmAiSuggestion, processDocumentAi, setAiDocumentAssist } from "@/server/modules/document-ai";
import { searchArticles, saveArticle, verifyArticle } from "@/server/modules/knowledge";
import { askAssistant } from "@/server/modules/ai-support";
import { buildOrgExport, cancelOrgDeletion, requestOrgDeletion, runRetention, RetentionError } from "@/server/modules/retention";
import { FleetLimitError, syncFleetUsage } from "@/server/modules/fleet-billing";
import { importFleet } from "@/server/modules/fleet-import";
import { updateMemberAccess, TeamError } from "@/server/modules/team";
import { getSetupChecklist } from "@/server/modules/setup";
import { EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { updateSetting } from "@/server/settings";
import { addMember, makeOrgWithOwner, makeStaff, subscribe } from "./helpers";
import { FakePaymentProvider } from "./stripe-helpers";

class MemoryStorage implements StorageProvider {
  readonly name = "local" as const;
  files = new Map<string, Buffer>();
  async put(key: string, body: Buffer) { this.files.set(key, body); return { key, sizeBytes: body.length }; }
  async get(key: string) { const b = this.files.get(key); if (!b) throw new Error("missing"); return b; }
  async delete(key: string) { this.files.delete(key); }
  async signedDownloadUrl() { return null; }
}
const clean: MalwareScanner = { name: "dev", scan: async () => ({ status: "CLEAN" }) };
const storage = new MemoryStorage();
const pdf = (extra = "") => Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${extra}\n%%EOF`);
const uid = () => Math.random().toString(36).slice(2, 10);

const aiCalls: string[] = [];
const fakeAi: AiProvider = {
  name: "mock",
  async classifyDocument({ fileName }) {
    aiCalls.push(`doc:${fileName}`);
    return { data: { category: "INSURANCE", title: "Insurance certificate", expiresOn: "2027-05-01", issuedOn: null, confidence: "high", note: "" }, model: "test", isTestData: true, inputTokens: 10, outputTokens: 5 };
  },
  async answerSupport({ question, articles }) {
    aiCalls.push(`q:${question}`);
    return { data: { answerable: true, answer: "Use the Documents page.", articleIds: [articles[0].id, "00000000-0000-0000-0000-000000000000"] }, model: "test", isTestData: true, inputTokens: 20, outputTokens: 8 };
  },
};

beforeAll(() => {
  __setStorageForTests(storage);
  __setScannerForTests(clean);
});
afterAll(() => {
  __setStorageForTests(undefined);
  __setScannerForTests(undefined);
  __setPaymentProviderForTests(null);
  setAiProviderForTests(null);
});

async function paidOrg(plan: "starter" | "professional" = "professional") {
  const t = await makeOrgWithOwner(`P4 ${uid()}`);
  await subscribe(t.org.id, plan);
  return t;
}

/** AI is not on either plan. Tests that exercise the unused code grant the key themselves. */
async function grantPlanFeature(planKey: "starter" | "professional", key: string) {
  const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { key: planKey } });
  await db.planEntitlement.upsert({
    where: { planId_key: { planId: plan.id, key } },
    update: { enabled: true },
    create: { planId: plan.id, key },
  });
}

describe("training academy", () => {
  it("completing every lesson and passing every quiz issues a verifiable completion record", async () => {
    const { ctx } = await paidOrg("starter");
    const course = await getCourse(ctx, "getting-started-with-truckpilot-pro");
    for (const m of course.modules) for (const l of m.lessons) await completeLesson(ctx, l.id);
    for (const m of course.modules) {
      for (const q of m.quizzes) {
        const raw = await db.quiz.findUniqueOrThrow({ where: { id: q.id } });
        const answers = Object.fromEntries((raw.questions as { id: string; correctIndex: number }[]).map((x) => [x.id, x.correctIndex]));
        const wrong = Object.fromEntries(Object.keys(answers).map((k) => [k, answers[k] === 0 ? 1 : 0]));
        expect((await submitQuiz(ctx, q.id, wrong)).passed).toBe(false);
        expect((await submitQuiz(ctx, q.id, answers)).passed).toBe(true);
      }
    }
    const after = await getCourse(ctx, course.slug);
    expect(after.progress?.percentComplete).toBe(100);
    expect(after.certificate).not.toBeNull();
    expect((await verifyCertificate(after.certificate!.verificationCode))?.course.title).toBe(course.title);
    expect(await verifyCertificate("not-a-real-code-123")).toBeNull();
  });

  it("courses can only be assigned to members of the same company", async () => {
    const a = await paidOrg();
    const b = await paidOrg();
    const course = await db.course.findFirstOrThrow({ where: { status: "PUBLISHED" } });
    await expect(assignCourse(a.ctx, { courseId: course.id, userIds: [b.owner.id] })).rejects.toThrow();
    const r = await assignCourse(a.ctx, { courseId: course.id, userIds: [a.owner.id] });
    expect(r.assigned).toBe(1);
  });
});

describe("audit preparation", () => {
  it("builds items from the fleet, tracks status, requires notes for overrides, and packages files with an index", async () => {
    const { ctx, org } = await paidOrg();
    const v = await createVehicle(ctx, { type: "TRACTOR", unitNumber: `U${uid()}` });
    await uploadDocument(ctx, { bytes: pdf("ins"), fileName: "insurance.pdf", meta: { title: "Insurance", category: "INSURANCE", expiresOn: "2030-01-01" } });
    await uploadDocument(ctx, { bytes: pdf("reg"), fileName: "reg.pdf", meta: { title: "Registration", category: "VEHICLE_REGISTRATION", vehicleId: v.id, expiresOn: "2000-01-01" } });
    const prep = await createAuditPrep(ctx, { title: "New entrant audit" });
    const data = await getAuditPrep(ctx, prep.id);
    const items = data.sections.flatMap((s) => s.items);
    expect(items.find((i) => i.key === "insurance")?.autoStatus).toBe("MET");
    expect(items.find((i) => i.key === `vehicle_registration:${v.id}`)?.autoStatus).toBe("EXPIRED");
    expect(items.find((i) => i.key === "operating_authority")?.autoStatus).toBe("MISSING");

    const hos = items.find((i) => i.key === "hos_records")!;
    await expect(setItemOverride(ctx, prep.id, hos.id, { manualStatus: "NOT_APPLICABLE" })).rejects.toThrow(AuditPrepError);
    await setItemOverride(ctx, prep.id, hos.id, { manualStatus: "MET", note: "Kept in the ELD portal" });
    const general = await uploadDocument(ctx, { bytes: pdf("acc"), fileName: "accidents.pdf", meta: { title: "Accident register", category: "GENERAL" } });
    const reg = items.find((i) => i.key === "accident_register")!;
    await linkItemDocument(ctx, prep.id, reg.id, general.documentId);
    const after = await getAuditPrep(ctx, prep.id);
    expect(after.prep.readinessPercent).toBeGreaterThan(data.prep.readinessPercent);

    const { zip } = await generateAuditPackage(ctx, prep.id);
    const files = unzipSync(zip);
    const index = strFromU8(files["INDEX.csv"]);
    expect(index).toContain("Kept in the ELD portal");
    expect(Object.keys(files).some((f) => f.startsWith("Company records/Insurance certificate"))).toBe(true);
    expect(strFromU8(files["README.txt"])).toMatch(/not an audit/);
    expect(await db.auditLog.count({ where: { organizationId: org.id, action: "audit_prep.package" } })).toBe(1);
  });

  it("other companies and members limited to some drivers can't open the workspace", async () => {
    const a = await paidOrg();
    const b = await paidOrg();
    const prep = await createAuditPrep(a.ctx, { title: "Mine" });
    await expect(getAuditPrep(b.ctx, prep.id)).rejects.toThrow(NotFoundError);
    const d = await createDriver(a.ctx, { firstName: "Sam", lastName: "Scoped" });
    const fm = await addMember(a.org.id, "org.fleet_manager");
    await db.organizationMember.updateMany({ where: { userId: fm.user.id }, data: { scopedDriverIds: [d.id] } });
    const scoped = (await loadTenantContext(fm.user.id, a.org.id)) as TenantContext;
    await expect(getAuditPrep(scoped, prep.id)).rejects.toThrow(AuthorizationError);
  });

  it("requires the audit feature", async () => {
    const t = await paidOrg("starter");
    const bare = await db.subscriptionPlan.create({ data: { key: `bare-audit-${uid()}`, name: "Bare", monthlyPriceCents: 100, isPurchasable: false, isVisible: false, includedVehicles: 1, includedDrivers: 1, entitlements: { create: [{ key: "feature.documents" }] } } });
    await db.subscription.updateMany({ where: { organizationId: t.org.id }, data: { planId: bare.id } });
    await expect(createAuditPrep(t.ctx, { title: "x workspace" })).rejects.toThrow(EntitlementError);
  });
});

describe("templates", () => {
  it("published templates render to PDF and drafts are hidden", async () => {
    const { ctx } = await paidOrg("starter");
    const r = await downloadTemplate(ctx, "accident-register");
    expect(Buffer.from(r.bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const staff = await makeStaff("SUPER_ADMIN");
    const key = `draft-${uid()}`;
    await saveTemplate(staff, null, { key, title: "Draft form", category: "GENERAL", status: "DRAFT", body: JSON.stringify({ sections: [{ heading: "A" }] }) });
    await expect(downloadTemplate(ctx, key)).rejects.toThrow(NotFoundError);
    await expect(saveTemplate(staff, null, { key: `bad-${uid()}`, title: "Bad", category: "GENERAL", status: "DRAFT", body: "{not json" })).rejects.toThrow();
  });
});

describe("partner marketplace", () => {
  it("publishing needs real https links and, for licensed referrals, a legal review", async () => {
    const staff = await makeStaff("SUPER_ADMIN");
    const base = { slug: `ins-${uid()}`, name: "Ins Co", category: "Commercial trucking insurance", description: "Insurance for trucks and fleets.", applicationUrl: "https://ins.test/apply", disclosure: "We may receive a referral fee for this link.", status: "PUBLISHED" as const };
    await expect(savePartner(staff, null, { ...base, requiresLicensedReferral: true })).rejects.toThrow(/legal review/);
    await expect(savePartner(staff, null, { ...base, applicationUrl: "https://example.com/apply" })).rejects.toThrow(PartnerError);
    await expect(savePartner(staff, null, { ...base, trackingUrlTemplate: "https://ins.test/r" })).rejects.toThrow(/click_id/);
    const p = await savePartner(staff, null, { ...base, trackingUrlTemplate: "https://ins.test/r?sub={click_id}" });
    expect((await listVisiblePartners()).flatMap((g) => g.partners).some((x) => x.id === p.id)).toBe(true);
    expect((await listVisiblePartners()).flatMap((g) => g.partners).some((x) => x.slug === "sample-insurance-partner")).toBe(false);
  });

  it("clicks carry only an opaque token; postbacks are authenticated, idempotent and attributed", async () => {
    const staff = await makeStaff("SUPER_ADMIN");
    const { org } = await paidOrg();
    const p = await savePartner(staff, null, { slug: `fac-${uid()}`, name: "Factor Co", category: "Freight factoring", description: "Freight factoring for carriers.", applicationUrl: "https://factor.test", trackingUrlTemplate: "https://factor.test/go?cid={click_id}", disclosure: "We may receive a referral fee for this link.", status: "PUBLISHED" });
    const url = await recordClick(p.slug, { organizationId: org.id, userId: null, sourcePage: "/app/partners" });
    const token = new URL(url).searchParams.get("cid")!;
    expect(url).not.toContain(org.id);
    expect(await db.affiliateClick.count({ where: { partnerId: p.id, clickToken: token, organizationId: org.id } })).toBe(1);

    await db.affiliatePartner.update({ where: { id: p.id }, data: { postbackSecretHash: hashSecret("s3cret-value") } });
    await expect(recordPostback({ partner: p.slug, secret: "wrong", ref: "R1" })).rejects.toThrow(PartnerError);
    await recordPostback({ partner: p.slug, secret: "s3cret-value", ref: "R1", click_id: token, status: "referred" });
    const c = await recordPostback({ partner: p.slug, secret: "s3cret-value", ref: "R1", click_id: token, status: "confirmed", commission: "45.50" });
    expect(await db.affiliateConversion.count({ where: { partnerId: p.id } })).toBe(1);
    expect(c).toMatchObject({ status: "CONFIRMED", commissionCents: 4550, organizationId: org.id });
  });
});

describe("AI document suggestions", () => {
  it("nothing is sent until the owner opts in; suggestions apply only when confirmed", async () => {
    setAiProviderForTests(fakeAi);
    await grantPlanFeature("professional", "feature.ai_documents");
    const { ctx } = await paidOrg();
    const before = await uploadDocument(ctx, { bytes: pdf("a"), fileName: "first.pdf", meta: { title: "first", category: "GENERAL" } });
    expect((await db.document.findUniqueOrThrow({ where: { id: before.documentId } })).aiStatus).toBeNull();

    await setAiDocumentAssist(ctx, true);
    const up = await uploadDocument(ctx, { bytes: pdf("b"), fileName: "cert.pdf", meta: { title: "scan", category: "GENERAL" } });
    expect((await db.document.findUniqueOrThrow({ where: { id: up.documentId } })).aiStatus).toBe("PENDING");
    await processDocumentAi({ documentId: up.documentId });
    let doc = await db.document.findUniqueOrThrow({ where: { id: up.documentId } });
    expect(doc.aiStatus).toBe("READY");
    expect(doc.category).toBe("GENERAL"); // not applied yet
    expect(doc.expiresOn).toBeNull();

    await confirmAiSuggestion(ctx, up.documentId, { title: "Insurance certificate", category: "INSURANCE", expiresOn: "2027-05-01" });
    doc = await db.document.findUniqueOrThrow({ where: { id: up.documentId } });
    expect(doc).toMatchObject({ aiStatus: "CONFIRMED", category: "INSURANCE" });
    expect(doc.expiresOn?.toISOString().slice(0, 10)).toBe("2027-05-01");
    expect(doc.extractionConfirmedAt).not.toBeNull();
    setAiProviderForTests(null);
  });

  it("starter plans can't turn suggestions on", async () => {
    const { ctx } = await paidOrg("starter");
    await expect(setAiDocumentAssist(ctx, true)).rejects.toThrow(EntitlementError);
  });
});

describe("help center and assistant", () => {
  it("search returns product articles; unverified regulatory articles stay hidden until verified", async () => {
    expect((await searchArticles("upload documents expiration")).some((a) => a.slug === "uploading-documents")).toBe(true);
    const staff = await makeStaff("SUPER_ADMIN");
    const slug = `reg-${uid()}`;
    const a = await saveArticle(staff, null, { slug, title: "Zebrafinch rule overview", summary: "Summary for a regulatory article.", body: "Zebrafinch regulatory body text that is long enough.", category: "Rules", kind: "REGULATORY", status: "PUBLISHED", sources: JSON.stringify([{ title: "eCFR", url: "https://www.ecfr.gov/" }]) });
    expect((await searchArticles("zebrafinch")).length).toBe(0);
    await verifyArticle(staff, a.id, "Pat Reviewer, compliance consultant");
    expect((await searchArticles("zebrafinch")).map((x) => x.slug)).toEqual([slug]);
    await saveArticle(staff, a.id, { slug, title: "Zebrafinch rule overview", summary: "Summary for a regulatory article.", body: "Changed zebrafinch body text, long enough again.", category: "Rules", kind: "REGULATORY", status: "PUBLISHED", sources: JSON.stringify([{ title: "eCFR", url: "https://www.ecfr.gov/" }]) });
    expect((await searchArticles("zebrafinch")).length).toBe(0);
  });

  it("answers only with retrieved articles, logs the question and enforces a daily limit", async () => {
    setAiProviderForTests(fakeAi);
    await grantPlanFeature("starter", "feature.ai_support");
    const { ctx, org } = await paidOrg("starter");
    const r = await askAssistant(ctx, "How do I upload documents?");
    expect(r.answerable).toBe(true);
    expect(r.articles.length).toBe(1);
    const none = await askAssistant(ctx, "qwertyuiop asdfghjkl");
    expect(none.answerable).toBe(false);
    expect(aiCalls.filter((c) => c.startsWith("q:qwerty")).length).toBe(0); // no model call without articles
    expect(await db.aiSupportMessage.count({ where: { organizationId: org.id } })).toBe(2);
    await updateSetting(await makeStaff("SUPER_ADMIN"), "support.assistant", { enabled: true, dailyLimitPerOrg: 2, maxArticles: 5 });
    await expect(askAssistant(ctx, "How do I upload documents?")).rejects.toThrow(/limit/);
    await updateSetting(await makeStaff("SUPER_ADMIN"), "support.assistant", { enabled: true, dailyLimitPerOrg: 30, maxArticles: 5 });
    setAiProviderForTests(null);
  });
});

describe("retention and deletion", () => {
  it("owners export everything and schedule a cancellable deletion; the purge keeps billing and audit records", async () => {
    const { ctx, org } = await paidOrg();
    await createDriver(ctx, { firstName: "Del", lastName: "Etion" });
    const up = await uploadDocument(ctx, { bytes: pdf("del"), fileName: "d.pdf", meta: { title: "Doc", category: "GENERAL" } });
    const exp = unzipSync((await buildOrgExport(ctx)).zip);
    expect(Object.keys(exp)).toEqual(expect.arrayContaining(["drivers.csv", "company.json", "README.txt"]));
    expect(Object.keys(exp).some((k) => k.startsWith("documents/"))).toBe(true);

    await expect(requestOrgDeletion(ctx, "wrong name")).rejects.toThrow(RetentionError);
    await requestOrgDeletion(ctx, ctx.organizationName);
    await cancelOrgDeletion(ctx);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).deletionScheduledFor).toBeNull();
    const at = await requestOrgDeletion(ctx, ctx.organizationName);
    const keyBefore = (await db.documentVersion.findFirstOrThrow({ where: { documentId: up.documentId } })).storageKey;

    await runRetention(new Date(at.getTime() + 60_000));
    const o = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(o.dataPurgedAt).not.toBeNull();
    expect(o.name).toBe("Deleted organization");
    expect(await db.driver.count({ where: { organizationId: org.id } })).toBe(0);
    expect(await db.document.count({ where: { organizationId: org.id } })).toBe(0);
    expect(await db.organizationMember.count({ where: { organizationId: org.id } })).toBe(0);
    expect(storage.files.has(keyBefore)).toBe(false);
    expect(await db.subscription.count({ where: { organizationId: org.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { organizationId: org.id, action: "org.data_purged" } })).toBe(1);
  });

  it("ended subscriptions are purged only after the read-only period and the final notice window", async () => {
    const t = await makeOrgWithOwner(`Lapsed ${uid()}`);
    await subscribe(t.org.id, "starter", { status: "CANCELED", canceledAt: new Date(Date.now() - 100 * 86_400_000) });
    const now = new Date();
    await runRetention(now); // retention ended 10 days ago, but no notice has been sent yet
    let o = await db.organization.findUniqueOrThrow({ where: { id: t.org.id } });
    expect(o.dataPurgedAt).toBeNull();
    expect((o.retentionNotices as { sent: number[] }).sent).toEqual(expect.arrayContaining([30, 7]));
    await runRetention(new Date(now.getTime() + 3 * 86_400_000));
    expect((await db.organization.findUniqueOrThrow({ where: { id: t.org.id } })).dataPurgedAt).toBeNull();
    await runRetention(new Date(now.getTime() + 8 * 86_400_000));
    o = await db.organization.findUniqueOrThrow({ where: { id: t.org.id } });
    expect(o.dataPurgedAt).not.toBeNull();
  });

  it("deleted documents are purged after the configured number of days", async () => {
    const { ctx } = await paidOrg();
    const up = await uploadDocument(ctx, { bytes: pdf("old"), fileName: "old.pdf", meta: { title: "Old", category: "GENERAL" } });
    await deleteDocument(ctx, up.documentId);
    await runRetention(new Date(Date.now() + 5 * 86_400_000));
    expect(await db.document.count({ where: { id: up.documentId } })).toBe(1);
    await runRetention(new Date(Date.now() + 31 * 86_400_000));
    expect(await db.document.count({ where: { id: up.documentId } })).toBe(0);
  });
});

describe("fleet-size billing", () => {
  it("enforces plan limits and keeps Stripe add-on quantities equal to the active fleet", async () => {
    const fake = new FakePaymentProvider();
    __setPaymentProviderForTests(fake);
    const plan = await db.subscriptionPlan.create({ data: { key: `fleet-${uid()}`, name: "Fleet test", monthlyPriceCents: 5000, includedVehicles: 1, includedDrivers: 1, maxVehicles: 3, extraVehicleCents: 900, extraDriverCents: 0, stripeExtraVehiclePriceId: "price_extra_vehicle", isPurchasable: false, isVisible: false, entitlements: { create: [{ key: "feature.fleet" }] } } });
    const t = await makeOrgWithOwner(`Fleet ${uid()}`);
    await db.subscription.create({ data: { organizationId: t.org.id, planId: plan.id, status: "ACTIVE", unitPriceCents: 5000, activatedAt: new Date(), stripeSubscriptionId: `sub_${uid()}`, currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000) } });
    for (let i = 0; i < 3; i++) await createVehicle(t.ctx, { type: "TRACTOR", unitNumber: `F${i}` });
    await expect(createVehicle(t.ctx, { type: "TRACTOR", unitNumber: "F4" })).rejects.toThrow(FleetLimitError);
    const sub = await db.subscription.findFirstOrThrow({ where: { organizationId: t.org.id } });
    expect(sub.extraVehicles).toBe(2);
    expect(sub.stripeExtraVehicleItemId).toBe("si_price_extra_vehicle");
    const last = fake.calls.findLast((c) => c.method === "setAddOnQuantities")!;
    expect(last.args[1]).toEqual([{ priceId: "price_extra_vehicle", itemId: "si_price_extra_vehicle", quantity: 2 }]);
    expect((await syncFleetUsage(t.org.id))).toMatchObject({ skipped: "in_sync" });

    await createDriver(t.ctx, { firstName: "One", lastName: "Driver" });
    await expect(createDriver(t.ctx, { firstName: "Two", lastName: "Driver" })).rejects.toThrow(/includes 1 active drivers/);
    __setPaymentProviderForTests(null);
  });

  it("CSV import validates every row first and respects limits", async () => {
    const { ctx, org } = await paidOrg();
    const bad = await importFleet(ctx, "drivers", "First name,Last name,License state\nAna,Lopez,TX\n,Missing,CA\n", true);
    expect(bad.errors.length).toBe(1);
    expect(bad.imported).toBeUndefined();
    expect(await db.driver.count({ where: { organizationId: org.id } })).toBe(0);
    const vins = await importFleet(ctx, "vehicles", "Type,VIN\nTractor,1FUJGLDR0CLBP8834\nTrailer,1FUJGLDR0CLBP8834\n", false);
    expect(vins.errors[0].message).toMatch(/more than once/);
    const ok = await importFleet(ctx, "vehicles", "Type,Unit\nTractor,A1\n", true);
    expect(ok.imported).toBe(1);
  });
});

describe("team access configuration", () => {
  it("owners limit a fleet manager to chosen drivers and grant billing view; managers can't touch owners", async () => {
    const { ctx, org, owner } = await paidOrg();
    const d1 = await createDriver(ctx, { firstName: "Al", lastName: "One" });
    await createDriver(ctx, { firstName: "Bo", lastName: "Two" });
    const fm = await addMember(org.id, "org.fleet_manager");
    const member = await db.organizationMember.findFirstOrThrow({ where: { userId: fm.user.id } });
    await updateMemberAccess(ctx, member.id, { roleKey: "org.fleet_manager", extraPermissions: ["billing:read"], scopedDriverIds: [d1.id] });
    const fmCtx = (await loadTenantContext(fm.user.id, org.id)) as TenantContext;
    expect(fmCtx.permissions.has("billing:read")).toBe(true);
    expect((await listDrivers(fmCtx)).map((d) => d.id)).toEqual([d1.id]);

    const ownerMember = await db.organizationMember.findFirstOrThrow({ where: { userId: owner.id } });
    const mgr = await addMember(org.id, "org.fleet_manager", ["members:manage"]);
    await expect(updateMemberAccess(mgr.ctx, ownerMember.id, { roleKey: "org.fleet_manager" })).rejects.toThrow(AuthorizationError);
    await expect(updateMemberAccess(ctx, ownerMember.id, { roleKey: "org.fleet_manager" })).rejects.toThrow(TeamError);
    await expect(updateMemberAccess(ctx, member.id, { roleKey: "org.fleet_manager", extraPermissions: ["billing:manage" as "billing:read"] })).rejects.toThrow();

    const other = await paidOrg();
    const foreign = await createDriver(other.ctx, { firstName: "X", lastName: "Y" });
    await expect(updateMemberAccess(ctx, member.id, { roleKey: "org.fleet_manager", scopedDriverIds: [foreign.id] })).rejects.toThrow(NotFoundError);
  });

  it("the setup checklist reflects real data", async () => {
    const { ctx } = await paidOrg();
    const before = await getSetupChecklist(ctx);
    expect(before.steps.find((s) => s.key === "drivers")?.done).toBe(false);
    await createDriver(ctx, { firstName: "New", lastName: "Driver" });
    expect((await getSetupChecklist(ctx)).steps.find((s) => s.key === "drivers")?.done).toBe(true);
  });
});
