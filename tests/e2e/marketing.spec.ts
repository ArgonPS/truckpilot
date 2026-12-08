import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("marketing site", () => {
  test("homepage presents value proposition, independence notice and DB-driven pricing", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Trucking compliance, simplified." })).toBeVisible();
    await expect(page.getByRole("link", { name: /Get My Free Compliance Assessment/ }).first()).toBeVisible();
    await expect(page.getByTestId("independence-notice")).toContainText("not affiliated with");
    await expect(page.getByTestId("plan-starter")).toContainText("$29");
    await expect(page.getByTestId("plan-managed")).toContainText("Join the waitlist");
  });

  test("USDOT lookup shows public data labelled as test data and handles not-found and outage", async ({ page }) => {
    await page.goto("/dot-lookup");
    const input = page.getByLabel("USDOT number");
    await input.fill("1000001");
    await page.getByRole("button", { name: /Look up my company/ }).click();
    const result = page.getByTestId("carrier-result");
    await expect(result).toContainText("Example Freight Lines LLC");
    await expect(result).toContainText("Test data");
    await expect(result).toContainText("not an indication of a violation");

    await input.fill("4242");
    await page.getByRole("button", { name: /Look up my company/ }).click();
    await expect(page.getByText(/couldn.t find that USDOT number/)).toBeVisible();

    await input.fill("1000999");
    await page.getByRole("button", { name: /Look up my company/ }).click();
    await expect(page.getByText(/temporarily unavailable/)).toBeVisible();
  });

  test("service pages separate private fees from government fees", async ({ page }) => {
    await page.goto("/services/mcs-150-update-assistance");
    await expect(page.getByText("Private service fee", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/directly with FMCSA online at no cost/)).toBeVisible();
  });

  for (const path of ["/", "/pricing", "/login", "/register", "/contact"]) {
    test(`no serious accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
    });
  }
});
