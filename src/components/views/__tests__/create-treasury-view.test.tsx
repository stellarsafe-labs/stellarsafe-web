// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { show, signDialog, startDemo } from "@/components/__tests__/harness";
import { session } from "@/components/__tests__/session";
import { PEOPLE, USDC } from "@/lib/demo/people";
import { CreateTreasuryView } from "../create-treasury-view";
import { OverviewView } from "../overview-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

const { ben, guest } = PEOPLE;
afterEach(cleanup);
const click = async (name: string | RegExp) => userEvent.setup().click(await screen.findByRole("button", { name }));
/** Pastes: typing long addresses key by key is slow. */
async function type(label: string, text: string, i = 0) {
  const user = userEvent.setup();
  await user.click(screen.getAllByLabelText(label)[i]);
  await user.paste(text);
}
const step = (name: string) => screen.findByRole("heading", { level: 2, name });

/** Fill in every step and stop at the review. */
async function fillIn() {
  await type("Name", "St Mary's Church");
  await click("Add member");
  await type("Wallet address", ben.address, 1);
  await type("Name (optional)", "Benno", 1);
  await userEvent.setup().click(screen.getAllByRole("checkbox", { name: "Approver" })[1]);
  await click("Continue");
  await step("Payments");
  await click("USDC");
  await type("Largest payment allowed", "500");
  await click("Continue");
  await step("Budgets");
  await click("Add a budget");
  await type("Name", "Building");
  await type("Amount", "1000");
  await click("Continue");
  await step("Recipients");
  await click("Continue");
  await step("Rule changes");
  await click("Continue");
  await step("Review");
}

describe("creating a treasury", () => {
  it("asks for a wallet first", async () => {
    startDemo();
    show(<CreateTreasuryView />);
    await click("Connect wallet");
    expect(session.setConnectDialogOpen).toHaveBeenCalledWith(true);
  });

  it("creates what was reviewed, and keeps the names", async () => {
    const { gateway, records } = startDemo({ as: guest });
    show(<CreateTreasuryView />);
    await fillIn();
    expect(screen.getByText("Building")).toBeInTheDocument();
    expect(screen.getByText(ben.address)).toBeInTheDocument();
    expect(screen.getByText("Nobody can be paid until members approve a first recipient.")).toBeInTheDocument();
    await click("Create treasury");
    expect(await signDialog("Sign and create")).toContain("St Mary's Church, with 2 members and 1 budget");

    await waitFor(() => expect(session.push).toHaveBeenCalled());
    const id = (session.push.mock.calls[0][0] as string).replace("/t/", "");
    const view = await gateway.getTreasury(id);
    expect(view.members).toEqual([
      { address: guest.address, roles: 7 },
      { address: ben.address, roles: 2 },
    ]);
    expect(view.assets[0]).toMatchObject({
      token: USDC,
      policy: { maxAmount: 500_0000000n, tiers: [{ minAmount: 0n, approvals: 2 }] },
    });
    expect(view.budgets[0]).toMatchObject({ department: 1, limit: 1000_0000000n });
    expect(view.config).toMatchObject({ governanceThreshold: 2, governanceDelay: 86_400n, allowlistEnabled: true });
    expect(await records.getInfo(id)).toMatchObject({ name: "St Mary's Church" });
    const labels = JSON.parse(window.localStorage.getItem("stellarsafe:labels")!);
    expect(labels).toEqual({ addresses: { [ben.address]: "Benno" }, departments: { [id]: { 1: "Building" } } });

    // Its first page doesn't show an empty chart.
    cleanup();
    session.params = { treasuryId: id };
    show(<OverviewView />);
    expect(await screen.findByText("No payments in the last 6 months.")).toBeInTheDocument();
  });

  it("explains what is missing only after trying to continue", async () => {
    startDemo({ as: guest });
    show(<CreateTreasuryView />);
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    await click("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent("Give the treasury a name.");
    await type("Name", "Club");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("catches a change in an earlier step that breaks a later one", async () => {
    startDemo({ as: guest });
    show(<CreateTreasuryView />);
    await fillIn();
    await click("Edit members");
    await click("Remove Member 2");
    await click("Continue");
    // Payments still ask for 2 approvals, but only 1 approver is left.
    await click("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent("There would be 1 approver");
  });

  it("still opens the treasury when its name can't be saved", async () => {
    startDemo({ as: guest, records: { saveInfo: () => Promise.reject(new Error("offline")) } });
    show(<CreateTreasuryView />);
    await fillIn();
    await click("Create treasury");
    await signDialog("Sign and create");
    await waitFor(() => expect(session.push).toHaveBeenCalledWith(expect.stringMatching(/^\/t\/C/)));
    expect(within(document.body).queryByText("Not done")).not.toBeInTheDocument();
  });
});
