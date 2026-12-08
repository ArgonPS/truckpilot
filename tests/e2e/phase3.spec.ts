import { test, expect } from "@playwright/test";
import { login } from "./helpers";

const LP = ["dot-compliance-software", "trucking-compliance-services", "owner-operator-compliance", "new-entrant-safety-audit", "driver-qualification-files", "small-fleet-compliance", "trucking-compliance-checklist"];
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n% ${label}\ntrailer<<>>\n%%EOF\n`);

test.describe("Google Ads landing pages", () => {
  for (const slug of LP) {
    test(`/lp/${slug} has pricing, honest notices and a path to the free assessment`, async ({ page }) => {
      await page.goto(`/lp/${slug}?utm_source=google&utm_medium=cpc&utm_campaign=e2e&gclid=test-gclid`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("lp-pricing")).toBeVisible();
      await expect(page.getByTestId("lp-pricing")).not.toContainText("Managed");
      await expect(page.getByText(/not affiliated with, endorsed by or acting on behalf of FMCSA/)).toBeVisible();
      expect(await page.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
      await page.getByTestId("lp-cta").click();
      await expect(page).toHaveURL(/\/assessment/);
    });
  }
  test("services page says managed services aren't offered", async ({ page }) => {
    await page.goto("/lp/trucking-compliance-services");
    await expect(page.getByTestId("lp-note")).toContainText("self-service software");
  });
});

test.describe("subscribed customer workflow", () => {
  test("adds a driver and a truck, uploads documents, completes a task and views reports", async ({ page }) => {
    const stamp = Date.now().toString().slice(-6);
    await login(page, "owner@example.com");

    // Driver
    await page.goto("/app/drivers/new");
    await page.getByLabel("First name").fill("E2E");
    await page.getByLabel("Last name").fill(`Driver${stamp}`);
    await page.getByLabel("Medical certificate expiration").fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Add driver" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `E2E Driver${stamp}` })).toBeVisible();
    await expect(page.getByTestId("dq-checklist")).toBeVisible();
    await expect(page.getByTestId("task-list").first()).toContainText(`Medical certificate expires – E2E Driver${stamp}`);

    // DQ item upload from the driver page
    const firstDq = page.getByTestId("dq-checklist").getByTestId("file-input").first();
    await firstDq.setInputFiles({ name: "application.pdf", mimeType: "application/pdf", buffer: pdf("application") });
    await expect(page.getByTestId("dq-checklist").getByText("On file").first()).toBeVisible();

    // Vehicle
    await page.goto("/app/vehicles/new");
    await page.getByLabel("Unit number").fill(`E${stamp}`);
    await page.getByLabel("Registration expiration").fill(new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Add vehicle" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Unit E${stamp}` })).toBeVisible();
    await page.getByText("Log maintenance").click();
    await page.getByTestId("maintenance-form").getByLabel("Date").fill(new Date().toISOString().slice(0, 10));
    await page.getByTestId("maintenance-form").getByLabel("Description").fill("Oil and filter");
    await page.getByTestId("maintenance-form").getByRole("button", { name: "Add record" }).click();
    await expect(page.getByTestId("maintenance-table")).toContainText("Oil and filter");

    // Document vault: drag-and-drop zone (file chooser), search, preview, versions
    await page.goto("/app/documents");
    await page.getByTestId("document-uploader").getByLabel("Category").selectOption("INSURANCE");
    await page.getByTestId("document-uploader").getByTestId("file-input").setInputFiles({ name: `insurance-${stamp}.pdf`, mimeType: "application/pdf", buffer: pdf("insurance") });
    await expect(page.getByTestId("document-uploader").getByText("Uploaded")).toBeVisible();
    await page.getByLabel("Search documents").fill(`insurance-${stamp}`);
    await page.getByRole("button", { name: "Filter" }).click();
    await page.getByTestId("documents-table").getByRole("link").first().click();
    await expect(page.getByTestId("versions-table")).toContainText("v1");
    await expect(page.locator("iframe[title^='Preview of']")).toBeVisible();
    const dl = await page.request.get(await page.getByTestId("download-current").getAttribute("href") as string);
    expect(dl.status()).toBe(200);
    expect(dl.headers()["content-disposition"]).toContain("attachment");

    // Disguised file is rejected
    await page.goto("/app/documents");
    await page.getByTestId("document-uploader").getByTestId("file-input").setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
    await expect(page.getByTestId("document-uploader").getByText(/Upload a PDF or a photo/)).toBeVisible();

    // Complete a task
    await page.goto("/app/compliance?view=upcoming");
    await page.getByTestId("tasks-list").getByRole("link", { name: new RegExp(`E2E Driver${stamp}`) }).click();
    await page.getByLabel(/New medical certificate expiration date/).fill(new Date(Date.now() + 700 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Mark complete" }).click();
    await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible();

    // Calendar, reports, export
    await page.goto("/app/calendar");
    await expect(page.getByTestId("calendar-grid")).toBeVisible();
    await page.goto("/app/reports");
    await expect(page.getByTestId("report-summary")).toContainText("Checklist completion");
    const csv = await page.request.get("/api/reports/export/drivers");
    expect(csv.status()).toBe(200);
    expect(await csv.text()).toContain(`Driver${stamp}`);
  });

  test("support request round trip with staff reply", async ({ page, browser }) => {
    const subject = `E2E help ${Date.now()}`;
    await login(page, "owner@example.com");
    await page.goto("/app/help");
    await page.getByLabel("Subject").fill(subject);
    await page.getByLabel("How can we help?").fill("Where do I find my exports?");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByTestId("ticket-thread")).toContainText("Where do I find my exports?");

    const staffCtx = await browser.newContext({ storageState: { cookies: [{ name: "tp_consent", value: "v1.a0.m0", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
    const staff = await staffCtx.newPage();
    await login(staff, "support@example.com");
    await staff.goto("/admin/support");
    await staff.getByRole("link", { name: subject }).click();
    await staff.getByLabel("Reply or internal note").fill("Reports → Export your records.");
    await staff.getByRole("button", { name: "Save" }).click();
    await expect(staff.getByText("Reports → Export your records.")).toBeVisible();
    await staffCtx.close();

    await page.reload();
    await expect(page.getByTestId("ticket-thread")).toContainText("Reports → Export your records.");
  });

  test("staff can open a rule's review workflow but rules stay inactive", async ({ page }) => {
    await login(page, "admin@example.com");
    await page.goto("/admin/rules");
    await page.locator("a[href^='/admin/rules/']").first().click();
    await expect(page.getByText("pending professional review").first()).toBeVisible();
    await expect(page.getByText("Activation becomes available once the current version is professionally approved.")).toBeVisible();
  });
});

test.describe("tenant isolation in the browser", () => {
  test("another company's owner sees not-found for a document and driver they don't own, and downloads are refused", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/documents");
    const docHref = await page.getByTestId("documents-table").getByRole("link").first().getAttribute("href");
    await page.goto("/app/drivers");
    const driverHref = await page.getByTestId("drivers-table").getByRole("link").first().getAttribute("href");
    await page.context().clearCookies();
    await login(page, "owner2@example.com");
    // The app shell streams (loading UI), so the not-found page arrives with the shell's status; what matters is
    // that none of the other company's data is rendered.
    for (const href of [docHref!, driverHref!]) {
      await page.goto(href);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await expect(page.getByTestId("versions-table")).toHaveCount(0);
      await expect(page.getByTestId("driver-form")).toHaveCount(0);
    }
    const dl = await page.request.get(`/api/documents/${docHref!.split("/").pop()}/download`, { maxRedirects: 0 });
    expect(dl.status()).toBe(404);
  });
});
