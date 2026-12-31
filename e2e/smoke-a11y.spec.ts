import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PUBLIC = ["/", "/docs", "/docs/concepts", "/docs/security", "/docs/contract-interface", "/docs/sdk", "/connect"];
const SCREENS = [
  "",
  "/proposals",
  "/proposals/new",
  "/members",
  "/policies",
  "/transactions",
  "/activity",
  "/settings",
];

// The app's CSP would block the style tag below; the scan doesn't need it.
test.use({ bypassCSP: true });

/** Scan for WCAG A/AA issues once transitions have settled, so a mid-fade frame can't fail contrast checks. */
async function scan(page: Page) {
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  return new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
}

test("treasury screens fit a 375 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/connect");
  await page.getByRole("button", { name: /Ada Okafor/ }).click();
  await page.waitForURL("**/treasuries");
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.waitForURL(/\/t\/C/);
  const base = page.url();
  for (const sub of SCREENS) {
    await page.goto(base + sub);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, sub || "/").toBeLessThanOrEqual(375);
  }
});

for (const path of PUBLIC) {
  test(`smoke + a11y: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const results = await scan(page);
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

/** Opens the sample treasury as a member and returns its address. */
async function openTreasury(page: Page) {
  await page.goto("/connect");
  await page.getByRole("button", { name: /Ada Okafor/ }).click();
  await page.waitForURL("**/treasuries");
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.waitForURL(/\/t\/C/);
  return page.url();
}

async function scanAll(page: Page, base: string, paths: string[]) {
  for (const sub of paths) {
    await page.goto(base + sub);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Nothing may be wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${sub || "/"} is ${overflow}px too wide`).toBeLessThanOrEqual(0);
    const results = await scan(page);
    expect(
      results.violations.map(
        (v) =>
          `${sub || "/"} ${v.id}: ${v.nodes
            .map((n) => n.target.join(" "))
            .slice(0, 3)
            .join(" | ")}`,
      ),
    ).toEqual([]);
  }
}

test("smoke + a11y: treasury screens", async ({ page }) => {
  await scanAll(page, await openTreasury(page), SCREENS);
});

test("smoke + a11y: a proposal in every situation", async ({ page }) => {
  const base = await openTreasury(page);
  const proposals = await page.evaluate(() => {
    const data = JSON.parse(window.localStorage.getItem("stellarsafe:demo")!);
    const [first] = Object.values<{ state: { proposals: unknown } }>(data.treasuries);
    return Object.keys(first.state.proposals as object).length;
  });
  // The newest sample proposals: one of each situation.
  const details = Array.from({ length: 8 }, (_, i) => `/proposals/${proposals - 1 - i}`);
  await scanAll(page, base, details);
});

test("a11y: forms for changing members and rules", async ({ page }) => {
  await page.goto("/connect");
  await page.getByRole("button", { name: /Dev Raman/ }).click();
  await page.waitForURL("**/treasuries");
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.waitForURL(/\/t\/C/);
  const base = page.url();
  for (const [sub, button] of [
    ["/members", "Add member"],
    ["/members", "Remove Ben Lindqvist"],
    ["/policies", "Change payment rules for USDC"],
    ["/policies", "Add a budget"],
    ["/policies", "Change the waiting period for rule changes"],
    ["/policies", "Add a token"],
  ]) {
    await page.goto(base + sub);
    await page.getByRole("button", { name: button }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const wide = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(wide, `${button} is too wide`).toBeLessThanOrEqual(0);
    const results = await scan(page);
    expect(results.violations.map((v) => `${button} ${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  }
});

test("a11y: paused treasury", async ({ page }) => {
  await page.goto("/connect");
  await page.getByRole("button", { name: /Eve Tanaka/ }).click();
  await page.waitForURL("**/treasuries");
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.getByRole("button", { name: "Pause payments" }).click();
  await page.getByRole("button", { name: "Sign and pause" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  // While it fades out, its colors have too little contrast.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Payments are paused.")).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
  const results = await scan(page);
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
});

test("a11y: creating a treasury, step by step", async ({ page }) => {
  const check = async (step: string) => {
    await expect(page.getByRole("heading", { level: 2, name: step })).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide, `${step} is too wide`).toBeLessThanOrEqual(0);
    const results = await scan(page);
    expect(results.violations.map((v) => `${step} ${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  };
  const next = () => page.getByRole("button", { name: "Continue" }).click();

  await page.goto("/connect");
  await page.getByRole("button", { name: /Guest/ }).click();
  await page.waitForURL("**/treasuries");
  await page.getByRole("link", { name: "Create a treasury" }).first().click();
  await page.waitForURL("**/treasuries/new");
  await next();
  await expect(page.getByText("Give the treasury a name.")).toBeVisible();
  await check("Members");
  await page.getByLabel("Name", { exact: true }).fill("St Mary's Church");
  await next();
  await page.getByRole("button", { name: "USDC" }).click();
  await page.getByLabel("Largest payment allowed").fill("500");
  await check("Payments");
  await next();
  await page.getByRole("button", { name: "Add a budget" }).click();
  await page.getByLabel("Name").fill("Building");
  await page.getByLabel("Amount").fill("1000");
  await check("Budgets");
  await next();
  await page.getByRole("button", { name: "Add a recipient" }).click();
  await check("Recipients");
  await page.getByRole("button", { name: "Remove Recipient 1" }).click();
  await next();
  await page.getByLabel("Approvals needed").fill("1");
  await check("Rule changes");
  await next();
  await expect(page.getByText(/Guest can make payments of up to 500 USDC and change any rule alone/)).toBeVisible();
  await check("Review");

  await page.getByRole("button", { name: "Create treasury" }).click();
  await page.getByRole("button", { name: "Sign and create" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL(/\/t\/C/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "St Mary's Church" })).toBeVisible();
  const results = await scan(page);
  expect(results.violations.map((v) => `new treasury ${v.id}: ${v.nodes[0].target}`)).toEqual([]);
});

test("the landing page leads into the demo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try the demo" }).click();
  await page.waitForURL("**/connect");
  await expect(page.getByRole("button", { name: /Ada Okafor/ })).toBeVisible();
});

test("the landing page's example fits a 375 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // On two lines, the text spills out of its pill.
  const badge = page.getByText("Needs approvals", { exact: true });
  expect(await badge.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
});
