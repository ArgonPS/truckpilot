import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { __setStorageForTests, signDownloadToken, verifyDownloadToken, type StorageProvider } from "@/server/providers/storage";
import { __setScannerForTests, EICAR_TEST_STRING, type MalwareScanner, type ScanResult } from "@/server/providers/scanning";
import { createDownloadUrl, deleteDocument, getDocument, getDqFile, listDocuments, NotDownloadableError, processPendingScans, updateDocumentMeta, uploadDocument, UploadError } from "@/server/modules/documents";
import { createDriver } from "@/server/modules/fleet";
import { createCustomTask, getTask } from "@/server/modules/tasks";
import { EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { GET as fileGET } from "@/app/api/files/[token]/route";
import { addMember, isoIn, makeOrgWithOwner, subscribe } from "./helpers";

class MemoryStorage implements StorageProvider {
  readonly name = "local" as const;
  files = new Map<string, Buffer>();
  async put(key: string, body: Buffer) { this.files.set(key, body); return { key, sizeBytes: body.length }; }
  async get(key: string) { const b = this.files.get(key); if (!b) throw new Error("missing"); return b; }
  async delete(key: string) { this.files.delete(key); }
  async signedDownloadUrl() { return null; }
}
class SwitchScanner implements MalwareScanner {
  readonly name = "dev" as const;
  next: ScanResult | null = null;
  async scan({ body }: { body: Buffer }): Promise<ScanResult> {
    if (body.includes(Buffer.from(EICAR_TEST_STRING))) return { status: "INFECTED", detail: "EICAR" };
    return this.next ?? { status: "CLEAN" };
  }
}

const storage = new MemoryStorage();
const scanner = new SwitchScanner();
beforeAll(() => {
  __setStorageForTests(storage);
  __setScannerForTests(scanner);
});
afterAll(() => {
  __setStorageForTests(undefined);
  __setScannerForTests(undefined);
});

const uid = () => Math.random().toString(36).slice(2, 8);
const pdf = (extra = "") => Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${extra}\n%%EOF`);
const fileRoute = (token: string) => fileGET(new NextRequest(`http://localhost/api/files/${token}`), { params: Promise.resolve({ token }) } as never);

async function paidOrg(plan: "starter" | "professional" = "professional") {
  const t = await makeOrgWithOwner(`Docs ${uid()}`);
  await subscribe(t.org.id, plan);
  return t;
}

describe("document uploads", () => {
  it("stores a clean PDF privately, versions it and serves it through a short-lived signed link", async () => {
    const t = await paidOrg();
    const r = await uploadDocument(t.ctx, { bytes: pdf(), fileName: "insurance card.pdf", meta: { title: "Insurance", category: "INSURANCE", expiresOn: isoIn(100) } });
    expect(r.scanStatus).toBe("CLEAN");
    const doc = await getDocument(t.ctx, r.documentId);
    expect(doc.status).toBe("ACTIVE");
    expect(doc.versions[0].storageKey).toMatch(new RegExp(`^org/${t.org.id}/doc/${r.documentId}/v1-`));
    expect(storage.files.has(doc.versions[0].storageKey)).toBe(true);

    const url = await createDownloadUrl(t.ctx, r.documentId);
    expect(url).toMatch(/^\/api\/files\//);
    const res = await fileRoute(url.split("/").pop()!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await db.auditLog.count({ where: { organizationId: t.org.id, action: "document.download" } })).toBe(1);

    // New version keeps history and becomes current.
    const v2 = await uploadDocument(t.ctx, { bytes: pdf("v2"), fileName: "insurance 2027.pdf", documentId: r.documentId, meta: { title: "Insurance", category: "INSURANCE", expiresOn: isoIn(465) } });
    const after = await getDocument(t.ctx, r.documentId);
    expect(after.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(after.currentVersionId).toBe(v2.versionId);
    expect(after.expiresOn!.toISOString().slice(0, 10)).toBe(isoIn(465));
  });

  it("rejects disguised, empty and oversized files", async () => {
    const t = await paidOrg();
    const meta = { title: "x", category: "GENERAL" as const };
    await expect(uploadDocument(t.ctx, { bytes: Buffer.from("<html><script>alert(1)</script>"), fileName: "fake.pdf", meta })).rejects.toBeInstanceOf(UploadError);
    await expect(uploadDocument(t.ctx, { bytes: Buffer.from("MZ\x90\x00binary"), fileName: "invoice.pdf", meta })).rejects.toBeInstanceOf(UploadError);
    await expect(uploadDocument(t.ctx, { bytes: Buffer.alloc(0), fileName: "e.pdf", meta })).rejects.toBeInstanceOf(UploadError);
    await expect(uploadDocument(t.ctx, { bytes: Buffer.concat([pdf(), Buffer.alloc(25 * 1024 * 1024)]), fileName: "big.pdf", meta })).rejects.toBeInstanceOf(UploadError);
  });

  it("quarantines files that fail the malware scan and never makes them downloadable", async () => {
    const t = await paidOrg();
    const r = await uploadDocument(t.ctx, { bytes: pdf(EICAR_TEST_STRING), fileName: "eicar.pdf", meta: { title: "Suspicious", category: "GENERAL" } });
    expect(r.scanStatus).toBe("INFECTED");
    const doc = await getDocument(t.ctx, r.documentId);
    expect(doc.status).toBe("QUARANTINED");
    expect(storage.files.has(doc.versions[0].storageKey)).toBe(false);
    await expect(createDownloadUrl(t.ctx, r.documentId)).rejects.toBeInstanceOf(NotDownloadableError);
    // Even a forged-but-valid token for the version is refused by the file route.
    const res = await fileRoute(signDownloadToken(doc.versions[0].id, false));
    expect(res.status).toBe(404);
    expect(await db.auditLog.count({ where: { organizationId: t.org.id, action: "document.quarantined" } })).toBe(1);
  });

  it("holds files until an asynchronous scan finishes", async () => {
    const t = await paidOrg();
    scanner.next = { status: "PENDING" };
    const r = await uploadDocument(t.ctx, { bytes: pdf("async"), fileName: "pending.pdf", meta: { title: "Pending", category: "GENERAL" } });
    scanner.next = null;
    expect((await getDocument(t.ctx, r.documentId)).status).toBe("PENDING_SCAN");
    await expect(createDownloadUrl(t.ctx, r.documentId)).rejects.toBeInstanceOf(NotDownloadableError);
    await processPendingScans();
    const doc = await getDocument(t.ctx, r.documentId);
    expect(doc.status).toBe("ACTIVE");
    expect(doc.currentVersionId).toBe(r.versionId);
  });
});

describe("signed download tokens", () => {
  it("expire and cannot be tampered with", () => {
    const now = Date.now();
    const token = signDownloadToken("00000000-0000-0000-0000-000000000001", true, 300, now);
    expect(verifyDownloadToken(token, now + 299_000)).toEqual({ versionId: "00000000-0000-0000-0000-000000000001", inline: true });
    expect(verifyDownloadToken(token, now + 301_000)).toBeNull();
    const [v, , exp, sig] = token.split(".");
    expect(verifyDownloadToken(`${v}.0.${exp}.${sig}`, now)).toBeNull();
    expect(verifyDownloadToken(`00000000-0000-0000-0000-000000000002.1.${exp}.${sig}`, now)).toBeNull();
    expect(verifyDownloadToken("garbage", now)).toBeNull();
  });

  it("the file route returns 410 for an expired link", async () => {
    const res = await fileRoute(signDownloadToken("00000000-0000-0000-0000-000000000001", false, -10));
    expect(res.status).toBe(410);
  });
});

describe("tenant isolation and role scoping", () => {
  it("another organization can't list, read, change or download a document", async () => {
    const a = await paidOrg();
    const b = await paidOrg();
    const r = await uploadDocument(a.ctx, { bytes: pdf(), fileName: "a.pdf", meta: { title: "Org A secret", category: "GENERAL" } });
    expect((await listDocuments(b.ctx)).some((d) => d.id === r.documentId)).toBe(false);
    expect((await listDocuments(b.ctx, { q: "Org A secret" })).length).toBe(0);
    await expect(getDocument(b.ctx, r.documentId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createDownloadUrl(b.ctx, r.documentId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateDocumentMeta(b.ctx, r.documentId, { title: "pwned", category: "GENERAL" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteDocument(b.ctx, r.documentId)).rejects.toBeInstanceOf(NotFoundError);
    // Cross-tenant association attempts are refused too.
    const bDriver = await createDriver(b.ctx, { firstName: "B", lastName: "Driver" });
    await expect(uploadDocument(a.ctx, { bytes: pdf(), fileName: "x.pdf", meta: { title: "x", category: "GENERAL", driverId: bDriver.id } })).rejects.toBeInstanceOf(NotFoundError);
    const bTask = await createCustomTask(b.ctx, { title: "B task" });
    await expect(uploadDocument(a.ctx, { bytes: pdf(), fileName: "x.pdf", taskId: bTask.id, meta: { title: "x", category: "GENERAL" } })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a driver login sees and files only their own documents", async () => {
    const t = await paidOrg();
    const me = await createDriver(t.ctx, { firstName: "Self", lastName: "Driver" });
    const other = await createDriver(t.ctx, { firstName: "Other", lastName: "Driver" });
    const member = await addMember(t.org.id, "org.driver");
    await db.organizationMember.update({ where: { organizationId_userId: { organizationId: t.org.id, userId: member.user.id } }, data: { driverId: me.id } });
    const { loadTenantContext } = await import("@/server/auth/session");
    const ctx = (await loadTenantContext(member.user.id, t.org.id))!;
    const companyDoc = await uploadDocument(t.ctx, { bytes: pdf(), fileName: "company.pdf", meta: { title: "Company", category: "GENERAL" } });
    const otherDoc = await uploadDocument(t.ctx, { bytes: pdf(), fileName: "other.pdf", meta: { title: "Other's card", category: "MEDICAL_CERTIFICATE", driverId: other.id } });
    // Driver tries to attach to someone else: forced to themselves.
    const mine = await uploadDocument(ctx, { bytes: pdf(), fileName: "mine.pdf", meta: { title: "My card", category: "MEDICAL_CERTIFICATE", driverId: other.id, expiresOn: isoIn(300) } });
    expect((await getDocument(t.ctx, mine.documentId)).driverId).toBe(me.id);
    const visible = (await listDocuments(ctx)).map((d) => d.id);
    expect(visible).toEqual([mine.documentId]);
    await expect(getDocument(ctx, otherDoc.documentId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getDocument(ctx, companyDoc.documentId)).rejects.toBeInstanceOf(NotFoundError);
    // Uploading a medical certificate with an expiration updates the driver's tracked date.
    expect((await db.driver.findUniqueOrThrow({ where: { id: me.id } })).medicalCertExpiresOn!.toISOString().slice(0, 10)).toBe(isoIn(300));
  });
});

describe("entitlements and evidence", () => {
  it("read-only accounts can download but not upload; DQ files need the qualification feature", async () => {
    const starter = await paidOrg("starter");
    const bare = await db.subscriptionPlan.create({ data: { key: `bare-dq-${uid()}`, name: "Bare DQ", monthlyPriceCents: 100, isPurchasable: false, isVisible: false, includedVehicles: 1, includedDrivers: 1, entitlements: { create: [{ key: "feature.documents" }, { key: "feature.fleet" }] } } });
    await db.subscription.updateMany({ where: { organizationId: starter.org.id }, data: { planId: bare.id } });
    const d = await createDriver(starter.ctx, { firstName: "Q", lastName: "File" });
    await expect(uploadDocument(starter.ctx, { bytes: pdf(), fileName: "app.pdf", meta: { title: "Application", category: "DRIVER_QUALIFICATION", driverId: d.id, dqItemKey: "application" } })).rejects.toBeInstanceOf(EntitlementError);

    const t = await paidOrg();
    const pd = await createDriver(t.ctx, { firstName: "Q", lastName: "Pro" });
    const r = await uploadDocument(t.ctx, { bytes: pdf(), fileName: "app.pdf", meta: { title: "Application", category: "DRIVER_QUALIFICATION", driverId: pd.id, dqItemKey: "application" } });
    const dq = await getDqFile(t.ctx, pd.id);
    expect(dq.find((i) => i.key === "application")!.state).toBe("on_file");
    expect(dq.filter((i) => i.state === "missing").length).toBe(dq.length - 1);

    await db.subscription.updateMany({ where: { organizationId: t.org.id }, data: { status: "CANCELED", canceledAt: new Date() } });
    await expect(uploadDocument(t.ctx, { bytes: pdf(), fileName: "late.pdf", meta: { title: "Late", category: "GENERAL" } })).rejects.toBeInstanceOf(EntitlementError);
    expect(await createDownloadUrl(t.ctx, r.documentId)).toMatch(/^\/api\/files\//);
  });

  it("uploading with a task attaches the document as evidence", async () => {
    const t = await paidOrg();
    const task = await createCustomTask(t.ctx, { title: "Get updated COI" });
    const r = await uploadDocument(t.ctx, { bytes: pdf(), fileName: "coi.pdf", taskId: task.id, meta: { title: "COI", category: "INSURANCE" } });
    expect((await getTask(t.ctx, task.id)).documents.map((x) => x.document.id)).toEqual([r.documentId]);
  });
});
