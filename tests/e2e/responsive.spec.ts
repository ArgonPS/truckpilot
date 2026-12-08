import { test, expect } from "@playwright/test";

test("mobile homepage has a working menu and no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Owner-operators" })).toBeVisible();
  await page.keyboard.press("Escape");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("mobile pricing page stacks plans and stays within the viewport", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByTestId("plan-professional")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("mobile visitor completes the assessment without a USDOT number", async ({ page }) => {
  await page.goto("/assessment");
  const pick = (legend: string | RegExp, option: string) => page.getByRole("group", { name: legend }).getByLabel(option, { exact: true }).check();
  const next = () => page.getByTestId("wizard-next").click();
  await pick("Do you have a USDOT number?", "Not yet");
  await page.getByLabel("Company name").fill("Mobile Starter Trucking");
  await next();
  await page.getByLabel("Trucks / power units").fill("1");
  await page.getByLabel("Drivers (including you)").fill("1");
  await pick("Do any drivers need a CDL?", "Not sure");
  await next();
  await pick("Where do you operate?", "Not sure");
  await pick("Whose freight do you haul?", "Not sure");
  await page.getByRole("group", { name: /What do you haul/ }).getByRole("checkbox").first().check();
  await pick("Do you haul hazardous materials?", "Not sure");
  await next();
  await expect(page.getByRole("heading", { name: "Company history" })).toBeVisible();
  const unsureIfShown = async (legend: RegExp) => {
    const g = page.getByRole("group", { name: legend });
    if (await g.count()) await g.getByLabel("Not sure", { exact: true }).check();
  };
  await pick(/last 18 months/, "Not sure");
  await unsureIfShown(/safety audit notice/);
  await next();
  await expect(page.getByRole("heading", { name: "Your current records" })).toBeVisible();
  await unsureIfShown(/qualification file/);
  await unsureIfShown(/drug and alcohol testing/);
  await pick("Do you have vehicle inspection records?", "Not sure");
  await pick(/maintenance records/, "Not sure");
  await next();
  await expect(page.getByRole("heading", { name: "Anything you need help with?" })).toBeVisible();
  await next();
  await page.waitForURL(/\/assessment\/results\//);
  await expect(page.getByRole("heading", { level: 1, name: /Mobile Starter Trucking/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
