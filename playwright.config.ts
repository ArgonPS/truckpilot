import { defineConfig, devices } from "@playwright/test";

/**
 * Critical customer journeys. Runs against a local dev server using the seeded development
 * database (synthetic data only) and the dev email outbox.
 * CHROME_PATH lets sandboxes without Playwright's bundled browser use a system Chrome.
 */
const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};

/** Pre-decided cookie consent ("essential only") so the banner doesn't cover the page; the consent spec clears it. */
const consentDecided = {
  cookies: [{ name: "tp_consent", value: "v1.a0.m0", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const }],
  origins: [],
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure", launchOptions, storageState: consentDecided },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions }, testIgnore: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "pnpm dev", url: "http://localhost:3000/api/health", reuseExistingServer: true, timeout: 180_000, env: { AUTH_RATE_LIMIT: "off" } },
});
