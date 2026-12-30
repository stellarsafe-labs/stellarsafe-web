// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { proposalId, show, signDialog, startDemo } from "@/components/__tests__/harness";
import { session } from "@/components/__tests__/session";
import { PEOPLE, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import type { ProposalView } from "@/lib/contract/gateway";
import { ProposalDetailView } from "../proposal-detail-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

const { ada, ben, chloe, dev, eve, guest } = PEOPLE;
const READY = "Brand refresh, final milestone";
const SHORT = "Extra servers for load testing";
const WAITING = "Winter hackathon prizes";
const OVER_BUDGET = "Security audit deposit";
const EXPIRED = "Meetup venue deposit";
const RESET = "Contractor payout, milestone 3";
const RULE = "Add Farah Idris as an approver";

afterEach(cleanup);

async function open(title: string, as: { address: string } | null, options: Parameters<typeof startDemo>[0] = {}) {
  const backend = startDemo({ as, ...options });
  session.params.proposalId = await proposalId(backend, title);
  show(<ProposalDetailView />);
  await screen.findByRole("heading", { level: 1 });
  return backend;
}
const ACTIONS = ["Withdraw", "Veto", "Take back approval", "Approve", "Pay now", "Apply change"];
const actions = () =>
  screen
    .queryAllByRole("button")
    .map((b) => b.textContent!.trim())
    .filter((t) => ACTIONS.includes(t));
const click = (name: string) => userEvent.setup().click(screen.getByRole("button", { name }));

describe("which actions a member sees", () => {
  it.each([
    // Needs one more approval. Ada approved it, Dev proposed it.
    [SHORT, "ada", ada, ["Take back approval"]],
    [SHORT, "ben", ben, ["Approve"]],
    [SHORT, "chloe (proposer role, but not of this one)", chloe, []],
    [SHORT, "dev (may approve their own, as in the contract)", dev, ["Withdraw", "Approve"]],
    [SHORT, "eve (guardian)", eve, ["Veto"]],
    [SHORT, "a guest", guest, []],
    [SHORT, "nobody", null, []],
    // Ready to pay. Ben and Dev approved it, Chloé proposed it.
    [READY, "ada", ada, ["Approve", "Pay now"]],
    [READY, "ben (approver, not an executor)", ben, ["Take back approval"]],
    [READY, "chloe", chloe, ["Withdraw"]],
    [READY, "dev", dev, ["Take back approval", "Pay now"]],
    // Can't be paid yet.
    [WAITING, "ada", ada, ["Take back approval"]],
    [WAITING, "eve", eve, ["Veto"]],
    [OVER_BUDGET, "ada", ada, ["Take back approval"]],
  ])("%s, as %s", async (title, _, as, expected) => {
    await open(title, as);
    expect(actions()).toEqual(expected);
  });

  it("offers nothing on a proposal that ran out of time", async () => {
    await open(EXPIRED, ada);
    expect(actions()).toEqual([]);
    expect(screen.getByText("Closed without being carried out")).toBeInTheDocument();
  });

  it("never offers to approve something this app can't explain, but a guardian can still stop it", async () => {
    const unknown = (p: ProposalView): ProposalView => ({
      ...p,
      proposal: { ...p.proposal, action: { type: "Unknown", name: "SetSomethingNew" } as never },
    });
    const { gateway } = startDemo();
    const list = (await gateway.getProposals(NEBULA)).map(unknown);
    await open(SHORT, ben, { gateway: { getProposals: async () => list } });
    expect(screen.getAllByText("Unknown change (SetSomethingNew)").length).toBeGreaterThan(0);
    expect(actions()).toEqual([]);
    cleanup();
    await open(SHORT, eve, { gateway: { getProposals: async () => list } });
    expect(actions()).toEqual(["Veto"]);
  });
});

describe("what the page explains", () => {
  it("shows what the contract says it does next to the proposer's title, with the full address", async () => {
    await open(SHORT, ben);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(SHORT);
    expect(screen.getAllByText("Pay 1,240 USDC to Nimbus Cloud").length).toBeGreaterThan(0);
    expect(screen.getByText(VENDORS.cloud.address)).toBeInTheDocument();
  });

  it("lists who approved and who still can", async () => {
    await open(SHORT, ben);
    expect(screen.getByText("1 more needed.")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toContainEqual(expect.stringMatching(/Ada Okafor.*Approved/));
    expect(rows).toContainEqual(expect.stringMatching(/Ben Lindqvist.*Hasn't approved/));
    expect(rows).toContainEqual(expect.stringMatching(/Dev Raman.*Hasn't approved/));
    expect(rows.join()).not.toMatch(/Eve Tanaka|Chloé Martin.*Hasn't/);
  });

  it("counts down the waiting period", async () => {
    await open(WAITING, ada);
    // Its last approval was 10 hours ago, and the wait is one day.
    expect(screen.getByRole("timer")).toHaveTextContent("14 h 0 min");
  });

  it("explains a budget that is used up, in plain words", async () => {
    await open(OVER_BUDGET, ada);
    expect(screen.getByText(/is left in the Operations budget/)).toHaveTextContent(/The budget starts again on/);
  });

  it("explains approvals that stopped counting, and lets those members approve again", async () => {
    await open(RESET, ada);
    expect(screen.getByText(/Some approvals no longer count/)).toBeInTheDocument();
    expect(screen.getAllByText("No longer counts")).toHaveLength(2);
    expect(actions()).toContain("Approve");
  });

  it("shows a rule change as before and after", async () => {
    await open(RULE, ben);
    expect(screen.getByText("not a member").closest("dd")).toHaveTextContent("from not a member to approver");
  });

  it("says so when there is no such proposal", async () => {
    startDemo();
    session.params.proposalId = "9999";
    show(<ProposalDetailView />);
    expect(await screen.findByText("There is no proposal #9999")).toBeInTheDocument();
  });
});

describe("acting on a proposal", () => {
  it("approves, after saying what the approval leads to", async () => {
    const { gateway } = await open(SHORT, ben);
    await click("Approve");
    const text = await signDialog("Sign approval");
    expect(text).toContain("Pay 1,240 USDC to Nimbus Cloud");
    expect(text).toContain("This is the last approval needed. It can be carried out right away");
    const { proposal, state } = await gateway.getProposal(NEBULA, BigInt(session.params.proposalId));
    expect(proposal.approvals.map((a) => a.approver)).toEqual([ada.address, ben.address]);
    expect(state.blockedBy).toBeUndefined();
    expect(await screen.findByRole("button", { name: "Take back approval" })).toBeInTheDocument();
  });

  it("warns that a waiting period follows the last approval of a rule change", async () => {
    await open(RULE, ben);
    await click("Approve");
    expect(await signDialog("Sign approval")).toContain("A waiting period of 1 day starts");
  });

  it("counts an approval that is not the last one", async () => {
    await open(RESET, ada);
    await click("Approve");
    expect(await signDialog("Sign approval")).toContain("This will be approval 1 of 2.");
  });

  it("takes an approval back", async () => {
    const { gateway } = await open(SHORT, ada);
    await click("Take back approval");
    await signDialog("Sign and take back");
    const { proposal } = await gateway.getProposal(NEBULA, BigInt(session.params.proposalId));
    expect(proposal.approvals).toEqual([]);
  });

  it("pays, and the money leaves the treasury", async () => {
    const { gateway } = await open(READY, dev);
    const balance = async () => (await gateway.getTreasury(NEBULA)).assets[0].balance!;
    const before = await balance();
    await click("Pay now");
    expect(await signDialog("Sign and pay")).toContain("This can't be undone");
    expect(before - (await balance())).toBe(900_0000000n);
    expect(await screen.findByText("Paid")).toBeInTheDocument();
    expect(actions()).toEqual([]);
  });

  it.each([
    ["Veto", "Sign and veto", eve, SHORT],
    ["Withdraw", "Sign and withdraw", dev, SHORT],
  ])("%s closes the proposal", async (button, confirm, as, title) => {
    const { gateway } = await open(title, as);
    await click(button);
    await signDialog(confirm);
    const { proposal } = await gateway.getProposal(NEBULA, BigInt(session.params.proposalId));
    expect(proposal.status).toBe("Cancelled");
    expect(await screen.findByText("Cancelled", { selector: "p span" })).toBeInTheDocument();
  });

  it("does not offer to sign what the contract refuses", async () => {
    const { gateway } = await open(READY, dev);
    // Someone else pays it while this page is open.
    const paid = await gateway.execute(NEBULA, ada.address, BigInt(session.params.proposalId));
    await paid.submit(async (x) => x);
    await click("Pay now");
    expect(await screen.findByText("Not done")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign and pay" })).not.toBeInTheDocument();
  });
});
