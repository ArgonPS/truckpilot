import { test, expect } from "@playwright/test";
import { login } from "./helpers";

test.describe("self-service marketing", () => {
  test("pricing lists only catalogue features and no managed plan", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByTestId("plan-professional")).toContainText("Audit preparation workspace");
    await expect(page.getByTestId("plan-starter")).toContainText("Training academy");
    await expect(page.getByTestId("plan-starter")).not.toContainText("Audit preparation workspace");
    await expect(page.locator("body")).not.toContainText(/specialist|managed compliance/i);
  });

  test("help center searches articles and opens one", async ({ page }) => {
    await page.goto("/help-center?q=expiration%20reminders");
    await expect(page.getByTestId("kb-results")).toContainText("Uploading and organizing documents");
    await page.getByRole("link", { name: "Uploading and organizing documents" }).click();
    await expect(page.getByTestId("kb-article")).toContainText("Every file is scanned for malware");
  });

  test("partner page shows the referral disclosure and hides draft partners", async ({ page }) => {
    await page.goto("/partners");
    await expect(page.getByTestId("marketplace-disclosure")).toContainText("referral fee");
    await expect(page.locator("body")).not.toContainText("Sample Insurance Partner");
  });
});

test.describe("customer self-service tools", () => {
  test("owner takes a lesson and a quiz in the academy", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/academy");
    await expect(page.getByTestId("course-list")).toContainText("Getting started with TruckPilot Pro");
    await page.getByRole("link", { name: "Getting started with TruckPilot Pro" }).click();
    const done = page.locator("[data-testid^=complete-]").first();
    if (await done.count()) {
      await done.click();
      await expect(page.getByText(/Lesson marked complete|Course complete/).first()).toBeVisible();
    }
    const quiz = page.locator("[data-testid^=quiz-]").first();
    await expect(quiz).toBeVisible();
    for (const group of await quiz.locator("fieldset").all()) await group.locator("input[type=radio]").first().check();
    await quiz.getByRole("button", { name: /Submit/ }).click();
    await expect(page.getByText(/Passed with|Scored/).first()).toBeVisible();
  });

  test("owner builds an audit workspace and downloads the package", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/audit-center");
    await expect(page.getByTestId("audit-disclaimer")).toContainText("not an audit");
    await page.getByLabel("Workspace name").fill(`E2E audit ${Date.now()}`);
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/app\/audit-center\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("audit-readiness")).toContainText("%");
    const href = await page.getByTestId("download-package").getAttribute("href");
    const res = await page.request.get(href!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/zip");
  });

  test("templates download as PDF and fleet import checks rows first", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/templates");
    const href = await page.getByTestId("template-accident-register").getAttribute("href");
    const res = await page.request.get(href!);
    expect(res.headers()["content-type"]).toBe("application/pdf");

    await page.goto("/app/import?kind=drivers");
    await page.getByLabel("Or paste CSV").fill("First name,Last name\n,NoFirst\n");
    await page.getByRole("button", { name: "Check file" }).click();
    await expect(page.getByTestId("import-preview")).toContainText("Row 2");
    await expect(page.getByTestId("import-commit")).toHaveCount(0);
  });

  test("owner limits the fleet manager to selected drivers", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/settings/team");
    await page.getByRole("link", { name: "Riley Fleetmanager" }).click();
    await expect(page.getByTestId("access-form")).toBeVisible();
    await page.getByTestId("limitDrivers").check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText(/Select at least one driver/)).toBeVisible();
    await page.getByTestId("limitDrivers").uncheck();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Access updated").first()).toBeVisible();
  });

  test("help page offers the help center and data settings offer export", async ({ page }) => {
    await login(page, "owner@example.com");
    await page.goto("/app/help");
    await expect(page.getByRole("link", { name: "Help center" }).first()).toBeVisible();
    await page.goto("/app/settings/data");
    await expect(page.getByTestId("org-export")).toBeVisible();
    await expect(page.getByTestId("deletion-form")).toBeVisible();
  });
});
