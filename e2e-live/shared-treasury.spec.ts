import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { SHARED_TESTNET_TREASURY } from "../src/lib/contract/release";

const TREASURY = `/t/${SHARED_TESTNET_TREASURY}`;

test("anyone can look at the shared testnet treasury without a wallet", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  await page.goto(TREASURY);
  await expect(page.getByText(/^On-chain/).first()).toBeVisible();
  await expect(page.getByText(/You're viewing this treasury/)).toBeVisible();
  await expect(page.getByText("Money in the treasury")).toBeVisible();
  await expect(page.getByText(/[\d,.]+ SSUSD/).first()).toBeVisible();

  await page.goto(`${TREASURY}/members`);
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).not.toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add member" })).toHaveCount(0);

  await page.goto(`${TREASURY}/policies`);
  await expect(page.getByText("Payments in SSUSD")).toBeVisible();

  // The first payment ever made there.
  await page.goto(`${TREASURY}/proposals/0`);
  await expect(page.getByText(/100 SSUSD/).first()).toBeVisible();
  for (const name of ["Approve", "Pay now", "Veto"]) await expect(page.getByRole("button", { name })).toHaveCount(0);

  expect(problems).toEqual([]);
});

test("the landing page and the lookup lead to it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See a treasury on testnet" }).click();
  await page.waitForURL(`**${TREASURY}`);

  await page.goto("/treasuries/join");
  await page.getByRole("button", { name: /the project's testnet treasury/ }).click();
  await page.getByRole("button", { name: "Look up" }).click();
  await page.getByRole("link", { name: "View read-only" }).click();
  await page.waitForURL(`**${TREASURY}`);
});

test("live screens have no accessibility problems", async ({ page }) => {
  for (const path of ["", "/proposals", "/members", "/policies", "/activity"]) {
    await page.goto(TREASURY + path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.map((v) => `${path || "/"} ${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  }
});

test("says so when there is no treasury at an address", async ({ page }) => {
  // A token contract, not a treasury.
  await page.goto("/t/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC");
  await expect(page.getByText("Treasury not found")).toBeVisible();
});
