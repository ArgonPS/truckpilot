import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readLatestEmail } from "./helpers";

const next = (page: Page) => page.getByTestId("wizard-next").click();
const pick = (page: Page, legend: string | RegExp, option: string) =>
  page.getByRole("group", { name: legend }).getByLabel(option, { exact: true }).check();

async function answerRemainingSteps(page: Page) {
  await expect(page.getByRole("heading", { name: "Fleet and drivers" })).toBeVisible();
  await page.getByLabel("Trucks / power units").fill("3");
  await page.getByLabel("Drivers (including you)").fill("4");
  await pick(page, "Do any drivers need a CDL?", "Yes");
  await next(page);

  await expect(page.getByRole("heading", { name: "How you operate" })).toBeVisible();
  await pick(page, "Where do you operate?", "Across state lines (interstate)");
  await pick(page, "Whose freight do you haul?", "Other people's (for-hire)");
  await page.getByRole("group", { name: /What do you haul/ }).getByRole("checkbox").first().check();
  await pick(page, "Do you haul hazardous materials?", "No");
  await next(page);

  await expect(page.getByRole("heading", { name: "Company history" })).toBeVisible();
  await pick(page, /last 18 months/, "No");
  await next(page);

  await expect(page.getByRole("heading", { name: "Your current records" })).toBeVisible();
  await pick(page, /qualification file/, "Partly");
  await pick(page, /drug and alcohol testing/, "Yes");
  await pick(page, "Do you have vehicle inspection records?", "Yes, organized");
  await pick(page, /maintenance records/, "Some of them");
  await next(page);
}

test.describe("free assessment funnel", () => {
  test("lookup → confirm → questionnaire → results → register with prefill → billing", async ({ page }) => {
    await page.goto("/assessment");
    await pick(page, "Do you have a USDOT number?", "Yes");
    await page.getByLabel(/^USDOT number/).fill("1000001");
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByText("Example Freight Lines LLC").first()).toBeVisible();
    await expect(page.getByText("Test data").first()).toBeVisible();
    // Continuing without confirming is refused.
    await next(page);
    await expect(page.getByRole("alert").first()).toBeVisible();
    await page.getByRole("button", { name: "Yes, this is my company" }).click();
    await expect(page.getByText("Confirmed as your company")).toBeVisible();
    await expect(page.getByLabel("Company name")).toHaveValue("Example Freight Lines LLC");
    await next(page);

    await answerRemainingSteps(page);
    // Optional services step.
    await expect(page.getByRole("heading", { name: "Anything you need help with?" })).toBeVisible();
    await next(page);

    await page.waitForURL(/\/assessment\/results\//);
    await expect(page.getByRole("heading", { level: 1, name: /Your compliance assessment for Example Freight Lines LLC/ })).toBeVisible();
    await expect(page.getByText("Preliminary · informational")).toBeVisible();
    await expect(page.getByText("Test data").first()).toBeVisible();
    await expect(page.getByTestId("assessment-disclaimer")).toBeVisible();
    await expect(page.getByTestId("independence-notice")).toBeVisible();
    // Topics use "may apply" / "needs more information" language, never violation findings.
    await expect(page.locator("[data-testid^=topic-]").filter({ hasText: /violation/i })).toHaveCount(0);
    const suggested = page.getByTestId("suggested-plan");
    await expect(suggested).toBeVisible();

    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

    await suggested.getByRole("link", { name: "Create my account" }).click();
    await page.waitForURL(/\/register\?assessment=/);
    await expect(page.getByTestId("register-from-assessment")).toBeVisible();
    await expect(page.getByLabel("Company name")).toHaveValue("Example Freight Lines LLC");

    const email = `e2e-funnel-${Date.now()}@example.com`;
    await page.getByLabel("Full name").fill("Funnel Tester");
    await page.getByLabel("Business email").fill(email);
    await page.getByLabel("Phone number").fill("555-010-0142");
    await page.getByLabel("Password").fill("CorrectHorse!42");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

    const mail = await readLatestEmail(email);
    const link = mail.text.match(/https?:\/\/\S+/)![0];
    await page.goto(link);
    await page.waitForURL(/\/app/);
    await page.goto("/app/billing");
    await expect(page.getByTestId("choose-plan")).toBeVisible();
  });

  test("lookup outage keeps the USDOT number and allows manual continuation", async ({ page }) => {
    await page.goto("/assessment");
    await pick(page, "Do you have a USDOT number?", "Yes");
    await page.getByLabel(/^USDOT number/).fill("1000999");
    await page.getByRole("button", { name: "Look up" }).click();
    const outage = page.getByTestId("lookup-unavailable");
    await expect(outage).toContainText("temporarily unavailable");
    await outage.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("lookup-unavailable")).toBeVisible();
    await expect(page.getByLabel(/^USDOT number/)).toHaveValue("1000999");
    await page.getByLabel("Company name").fill("Outage Test Hauling LLC");
    await next(page);
    await expect(page.getByRole("heading", { name: "Fleet and drivers" })).toBeVisible();
  });

  test("assessment page has no serious accessibility violations", async ({ page }) => {
    await page.goto("/assessment");
    await expect(page.getByRole("heading", { name: "Your company" })).toBeVisible();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

test.describe("cookie consent", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("banner appears for new visitors and remembers an essential-only choice", async ({ page, context }) => {
    await page.goto("/");
    const banner = page.getByTestId("consent-banner");
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Essential only" }).click();
    await expect(banner).toBeHidden();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "tp_consent")?.value).toBe("v1.a0.m0");
    await page.reload();
    await expect(page.getByTestId("consent-banner")).toBeHidden();
  });
});

test.describe("staff console: Phase 2 pages", () => {
  for (const path of ["/admin/funnel", "/admin/providers", "/admin/settings", "/admin/payments", "/admin/email-templates"]) {
    test(`super admin can open ${path}`, async ({ page }) => {
      await page.goto("/login");
      await page.getByLabel("Email").fill("admin@example.com");
      await page.getByLabel("Password").fill("DemoPass!2026");
      await page.getByRole("button", { name: "Log in" }).click();
      await page.waitForURL((u) => !u.pathname.startsWith("/login"));
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }
});
