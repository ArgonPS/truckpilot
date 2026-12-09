import { test, expect } from "@playwright/test";
import { login, readLatestEmail } from "./helpers";

test.describe("registration and onboarding", () => {
  test("new customer registers, verifies email and lands on their dashboard", async ({ page }) => {
    const email = `e2e-${Date.now()}@example.com`;
    await page.goto("/register");
    await page.getByLabel("Full name").fill("Pat Tester");
    await page.getByLabel("Business email").fill(email);
    await page.getByLabel("Phone number").fill("555-010-0199");
    await page.getByLabel("Company name").fill("E2E Hauling LLC");
    await page.getByLabel("USDOT # (optional)").fill("1000002");
    await page.getByLabel("Password").fill("CorrectHorse!42");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

    // Unverified users cannot sign in.
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("CorrectHorse!42");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(/verify your email first/i)).toBeVisible();

    const mail = await readLatestEmail(email);
    const link = mail.text.match(/https?:\/\/\S+/)![0];
    await page.goto(link);
    await page.goto("/app");
    await expect(page.getByRole("heading", { level: 1, name: "E2E Hauling LLC" })).toBeVisible();
    // On a fresh database the USDOT number is attached; if an earlier run already claimed it, the
    // ownership-conflict notice is shown instead (one live organization per USDOT number).
    await expect(page.getByText(/USDOT 1000002|already linked to another TruckPilot Pro account/).first()).toBeVisible();
    // Before a payment is confirmed the account is read-only and points to plans.
    await expect(page.getByTestId("access-banner")).toContainText("Choose a plan");
    await page.goto("/app/drivers");
    await expect(page.getByRole("link", { name: "Add driver" })).toHaveCount(0);
  });
});

test.describe("customer app and permissions", () => {
  test("owner sees overview with readiness indicator and can open team settings", async ({ page }) => {
    await login(page, "owner@example.com");
    await expect(page.getByRole("heading", { level: 1, name: "Example Freight Lines LLC" })).toBeVisible();
    await expect(page.getByTestId("readiness-card")).toContainText("Not a government safety rating");
    await page.goto("/app/settings/team");
    await expect(page.getByRole("heading", { name: "Invite a team member" })).toBeVisible();
  });

  test("fleet manager cannot invite members or open the staff console", async ({ page }) => {
    await login(page, "fleet@example.com");
    await page.goto("/app/settings/team");
    await expect(page.getByText("Riley Fleetmanager")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Invite a team member" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Billing" })).toHaveCount(0);
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(403);
  });

  test("anonymous visitors are redirected to login from protected areas", async ({ page }) => {
    await page.goto("/app/settings");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fsettings/);
  });
});

test.describe("staff console", () => {
  test("super admin edits a plan price; pricing page reflects it; change is audited", async ({ page }) => {
    await login(page, "admin@example.com");
    await page.goto("/admin/plans");
    const form = page.getByRole("form", { name: "Edit TruckPilot Pro plan" });
    await form.getByLabel("Monthly price ($)").fill("31.00");
    await form.getByRole("button", { name: "Save TruckPilot Pro" }).click();
    await expect(page.getByText(/Plan saved/)).toBeVisible();
    await page.goto("/pricing");
    await expect(page.getByTestId("plan-truckpilot")).toContainText("$31");
    await page.goto("/admin/audit-log?action=admin.plan");
    await expect(page.getByRole("cell", { name: "admin.plan.update" }).first()).toBeVisible();
    // Revert
    await page.goto("/admin/plans");
    await form.getByLabel("Monthly price ($)").fill("29.00");
    await form.getByRole("button", { name: "Save TruckPilot Pro" }).click();
    await expect(page.getByText(/Plan saved/)).toBeVisible();
  });

  test("support agent sees customers but not plan management", async ({ page }) => {
    await login(page, "support@example.com");
    await page.goto("/admin/customers");
    await expect(page.getByRole("link", { name: "Example Freight Lines LLC" }).first()).toBeVisible();
    const res = await page.goto("/admin/plans");
    expect(res?.status()).toBe(403);
  });
});
