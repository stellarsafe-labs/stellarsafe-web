import { expect, test, type Page } from "@playwright/test";

async function connectAs(page: Page, name: RegExp) {
  await page.goto("/connect");
  await page.getByRole("button", { name }).click();
  await page.waitForURL("**/treasuries");
}

async function actAs(page: Page, name: string) {
  await page.getByRole("button", { name: /Wallet menu/ }).click();
  await page.getByRole("menuitem", { name: /Act as someone else/ }).hover();
  await page.getByRole("menuitem", { name: new RegExp(name) }).click();
  await expect(page.getByRole("button", { name: new RegExp(`connected as ${name}`) })).toBeVisible();
}

/** Read what the dialog says, sign, and wait until the demo network confirms it. */
async function sign(page: Page, confirm: string, says: RegExp) {
  const dialog = page.getByRole("dialog");
  await expect(page.getByRole("button", { name: confirm })).toBeEnabled();
  // The form that led here may still be fading out.
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText(says);
  await dialog.getByRole("button", { name: confirm }).click();
  await expect(dialog.getByText(/Confirmed in ledger/)).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Done" }).click();
}

test("propose, approve twice, pay: enforced from start to finish", async ({ page }) => {
  await connectAs(page, /Chloé Martin/);
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.getByRole("link", { name: "New payment" }).first().click();

  await page.getByLabel("Title").fill("E2E design invoice");
  await page.getByRole("combobox", { name: "Recipient" }).click();
  await page.getByRole("option", { name: /Pixelcraft Studio/ }).click();
  await page.getByLabel("Amount").fill("600");
  await page.getByRole("combobox", { name: "Budget" }).click();
  await page.getByRole("option", { name: /Marketing/ }).click();

  // 500 or more needs two approvals.
  await expect(page.getByText("2 approvals", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Review" }).click();
  await sign(page, "Sign and propose", /Pay 600 USDC to Pixelcraft Studio/);
  await page.waitForURL(/\/proposals\/\d+$/);
  const url = page.url();

  // Chloé is not an approver.
  await expect(page.getByText("0 of 2 approvals")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  await actAs(page, "Ben Lindqvist");
  await page.goto(url);
  await page.getByRole("button", { name: "Approve" }).click();
  await sign(page, "Sign approval", /approval 1 of 2/);
  await expect(page.getByText("1 of 2 approvals")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0);

  await actAs(page, "Dev Raman");
  await page.goto(url);
  await page.getByRole("button", { name: "Approve" }).click();
  await sign(page, "Sign approval", /last approval needed/);

  await page.getByRole("button", { name: "Pay now" }).click();
  await sign(page, "Sign and pay", /can't be undone/);
  await expect(page.getByText(/^Paid on/)).toBeVisible();

  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByText("Paid 600 USDC to Pixelcraft Studio").first()).toBeVisible();
});

test("a waiting period ends, and only then can the payment go out", async ({ page }) => {
  await connectAs(page, /Ada Okafor/);
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.getByRole("link", { name: "Proposals", exact: false }).first().click();
  await page.getByRole("link", { name: /Winter hackathon prizes/ }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0);
  await page.getByRole("button", { name: "Skip a day" }).click();
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();
});

test("adding a member takes a proposal, two approvals and a day", async ({ page }) => {
  await connectAs(page, /Chloé Martin/);
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.getByRole("link", { name: "Members" }).click();
  await page.getByRole("button", { name: "Change Chloé Martin's roles" }).click();
  await page.getByRole("checkbox", { name: "Approver" }).click();
  await expect(page.getByRole("dialog")).toContainText("Needs 2 approvals, then waits 1 day.");
  await page.getByRole("button", { name: "Review" }).click();
  await sign(page, "Sign and propose", /waiting period of 1 day/);
  await page.waitForURL(/\/proposals\/\d+$/);
  const url = page.url();

  for (const [name, says] of [
    ["Ben Lindqvist", /approval 1 of 2/],
    ["Ada Okafor", /A waiting period of 1 day starts/],
  ] as const) {
    await actAs(page, name);
    await page.goto(url);
    await page.getByRole("button", { name: "Approve" }).click();
    await sign(page, "Sign approval", says);
  }
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply change" })).toHaveCount(0);
  await page.getByRole("button", { name: "Skip a day" }).click();
  await page.getByRole("button", { name: "Apply change" }).click();
  await sign(page, "Sign and apply", /rules change as soon as this is confirmed/);
  await page.getByRole("link", { name: "Members" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Chloé Martin" })).toContainText("Approver");
});

test("a guardian can veto, and a guest can only look", async ({ page }) => {
  await connectAs(page, /Eve Tanaka/);
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.waitForURL(/\/t\/C/);
  const treasury = page.url();
  await page.getByRole("link", { name: /Extra servers for load testing/ }).click();
  await page.getByRole("button", { name: "Veto" }).click();
  await sign(page, "Sign and veto", /Pay 1,240 USDC to Nimbus Cloud/);
  await expect(page.getByText(/^Cancelled on/)).toBeVisible();

  await actAs(page, "Guest");
  await page.goto(treasury);
  await expect(page.getByText(/You're not a member of this treasury/)).toBeVisible();
  await page.goto(`${treasury}/proposals/new`);
  await expect(page.getByText(/can't propose payments here/)).toBeVisible();
});

test("a guardian pauses payments, and members resume them together", async ({ page }) => {
  await connectAs(page, /Eve Tanaka/);
  await page.getByRole("link", { name: "Nebula Labs Treasury" }).click();
  await page.waitForURL(/\/t\/C/);
  const treasury = page.url();
  await page.getByRole("button", { name: "Pause payments" }).click();
  await sign(page, "Sign and pause", /not even an approved one/);
  await expect(page.getByText(/Eve Tanaka paused them/)).toBeVisible();

  await actAs(page, "Dev Raman");
  await page.goto(treasury);
  await page.getByRole("link", { name: /Brand refresh, final milestone/ }).click();
  await page.waitForURL(/\/proposals\/\d+$/);
  const payment = page.url();
  await expect(page.getByText("Can't go ahead now.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0);

  await page.getByRole("button", { name: "Propose to resume" }).click();
  await page.getByRole("button", { name: "Review" }).click();
  await sign(page, "Sign and propose", /Resume payments/);
  await page.waitForURL((url) => url.href !== payment && /\/proposals\/\d+$/.test(url.pathname));
  await page.getByRole("button", { name: "Approve" }).click();
  await sign(page, "Sign approval", /approval 1 of 2/);
  await actAs(page, "Ada Okafor");
  await page.getByRole("link", { name: "See the proposal to resume" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await sign(page, "Sign approval", /waiting period of 1 day/);
  await page.getByRole("button", { name: "Skip a day" }).click();
  await page.getByRole("button", { name: "Apply change" }).click();
  await sign(page, "Sign and apply", /Resume payments/);
  await expect(page.getByText("Payments are paused.")).toHaveCount(0);
  await page.goto(payment);
  await expect(page.getByRole("button", { name: /Pay now|Approve/ }).first()).toBeVisible();
});
