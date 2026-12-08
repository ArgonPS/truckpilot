import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "DemoPass!2026";

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Reads the newest message to `to` from the development email outbox. */
export async function readLatestEmail(to: string): Promise<{ subject: string; text: string }> {
  const file = path.resolve(".storage/dev-outbox.jsonl");
  let found: { subject: string; text: string } | undefined;
  await expect
    .poll(() => {
      if (!existsSync(file)) return false;
      const lines = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
      found = lines.reverse().find((m) => m.to === to);
      return Boolean(found);
    }, { timeout: 20_000 })
    .toBe(true);
  return found!;
}
