// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { KnownAction } from "@stellarsafe/sdk";
import { choose, proposalId, show, signDialog, startDemo } from "@/components/__tests__/harness";
import { session } from "@/components/__tests__/session";
import { DEMO_TOKENS, EURC, PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import type { Backend } from "@/lib/treasury/backend";
import { MembersView } from "../members-view";
import { PolicyView } from "../policy-view";
import { ProposalDetailView } from "../proposal-detail-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

const { ada, chloe, dev, eve, guest } = PEOPLE;
afterEach(cleanup);
const user = () => userEvent.setup();
const press = async (name: string) => user().click(await screen.findByRole("button", { name }));
const review = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Review" });
async function retype(label: string, value: string) {
  const input = screen.getByLabelText(label);
  await user().clear(input);
  await user().type(input, value);
}

/** Finish the open form and return what was proposed. */
async function propose({ gateway }: Backend): Promise<KnownAction> {
  await user().click(review());
  await signDialog("Sign and propose");
  const [newest] = await gateway.getProposals(NEBULA);
  expect(newest.proposal.status).toBe("Pending");
  expect(newest.proposal.approvals).toEqual([]);
  expect(session.push).toHaveBeenCalledWith(`/t/${NEBULA}/proposals/${newest.proposal.id}`);
  return newest.proposal.action as KnownAction;
}

describe("changing members", () => {
  it("proposes a new member, says what it takes, and changes nothing yet", async () => {
    const backend = startDemo({ as: chloe });
    show(<MembersView />);
    await press("Add member");
    await user().type(screen.getByLabelText("Their wallet address"), guest.address);
    await user().type(screen.getByLabelText("Name (optional)"), "Grace");
    expect(review()).toBeDisabled();
    await user().click(screen.getByRole("checkbox", { name: "Approver" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("from not a member to approver");
    expect(dialog).toHaveTextContent("Needs 2 approvals, then waits 1 day.");
    // Another rule change is open, with an approval that would stop counting.
    expect(dialog).toHaveTextContent(/1 open proposal \(#\d+\) needs new approvals/);

    expect(await propose(backend)).toEqual({ type: "AddMember", member: guest.address, roles: 2 });
    expect((await backend.gateway.getTreasury(NEBULA)).members).toHaveLength(5);
    expect(await screen.findByText("2 changes proposed, not applied yet")).toBeInTheDocument();
  });

  it("won't propose what the contract would refuse in the end", async () => {
    startDemo({ as: chloe });
    show(<MembersView />);
    await press("Remove Ben Lindqvist");
    expect(screen.getByText(/There would be 2 approvers/)).toBeInTheDocument();
    expect(review()).toBeDisabled();
  });

  it("changes roles, and notices when nothing changed", async () => {
    const backend = startDemo({ as: chloe });
    show(<MembersView />);
    await press("Change Eve Tanaka's roles");
    expect(screen.getByText("This is how it is now.")).toBeInTheDocument();
    expect(review()).toBeDisabled();
    await user().click(screen.getByRole("checkbox", { name: "Proposer" }));
    expect(await propose(backend)).toEqual({ type: "UpdateMember", member: eve.address, roles: 9 });
  });

  it("offers changes only to proposers, and tells other members whom to ask", async () => {
    startDemo({ as: ada });
    show(<MembersView />);
    expect(await screen.findByText(/ask a proposer: Chloé Martin or Dev Raman\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Add member|Remove|Change)/ })).not.toBeInTheDocument();
    cleanup();
    startDemo({ as: ada });
    show(<PolicyView />);
    await screen.findByText("Payments in USDC");
    expect(screen.queryByRole("button", { name: /^(Add|Change|Remove|Stop)/ })).not.toBeInTheDocument();
  });
});

describe("changing rules", () => {
  async function openRules() {
    const backend = startDemo({ as: dev });
    show(<PolicyView />);
    await screen.findByText("Payments in USDC");
    return backend;
  }

  it("raises a budget, showing before and after", async () => {
    const backend = await openRules();
    await press("Change the Engineering budget");
    await retype("Budget", "9000.5");
    expect(screen.getByRole("dialog")).toHaveTextContent("from 8,000 USDC per month to 9,000.5 USDC per month");
    expect(await propose(backend)).toEqual({
      type: "SetBudget",
      department: 1,
      token: USDC,
      budget: { limit: 9000_5000000n, period: { type: "CalendarMonth" } },
    });
  });

  it("adds a budget with the next free number", async () => {
    const backend = await openRules();
    await press("Add a budget");
    await user().type(screen.getByLabelText("Name"), "Events");
    await user().type(screen.getByLabelText("Budget"), "100");
    await choose("How often it starts again", "Every quarter");
    expect(await propose(backend)).toMatchObject({
      department: 5,
      budget: { limit: 100_0000000n, period: { type: "CalendarQuarter" } },
    });
  });

  it("adds an approval level", async () => {
    const backend = await openRules();
    await press("Change payment rules for USDC");
    await press("Remove level 2");
    await press("More approvals for larger payments");
    await user().type(screen.getByLabelText("Level 2: from this amount"), "400");
    await user().type(screen.getByLabelText("Level 2: approvals"), "3");
    // Below level 1, which starts at 500.
    expect(screen.getByText(/Each level must start at a higher amount/)).toBeInTheDocument();
    expect(review()).toBeDisabled();
    await retype("Level 2: from this amount", "2000");
    expect(await propose(backend)).toEqual({
      type: "SetAssetPolicy",
      token: USDC,
      policy: {
        maxAmount: 20_000_0000000n,
        tiers: [
          { minAmount: 0n, approvals: 1 },
          { minAmount: 500_0000000n, approvals: 2 },
          { minAmount: 2000_0000000n, approvals: 3 },
        ],
      },
    });
  });

  it("allows a new token only after reading its name and decimals", async () => {
    const backend = await openRules();
    await press("Add a token");
    const address = screen.getByLabelText("Or another token's contract address");
    await user().type(address, USDC);
    expect(screen.getByText("This treasury already has rules for this token.")).toBeInTheDocument();
    await user().clear(address);
    await user().type(address, EURC);
    await press("Look up token");
    await user().type(await screen.findByLabelText("Largest payment allowed"), "50");
    expect(screen.getByRole("dialog")).toHaveTextContent("Change the payment rules for EURC");
    expect(await propose(backend)).toMatchObject({ type: "SetAssetPolicy", token: EURC });
    // The members who decide see the amount in the token, not in raw units.
    cleanup();
    session.params.proposalId = (await backend.gateway.getProposals(NEBULA))[0].proposal.id.toString();
    show(<ProposalDetailView />);
    expect((await screen.findAllByText(new RegExp(`50 ${DEMO_TOKENS[EURC].symbol}`))).length).toBeGreaterThan(0);
  });

  it.each<[string, () => Promise<unknown>, object]>([
    [
      "Change the approvals needed for rule changes",
      () => retype("Approvals needed", "3"),
      { type: "SetGovernanceThreshold", threshold: 3 },
    ],
    [
      "Change the waiting period for rule changes",
      () => retype("Wait for", "2"),
      { type: "SetGovernanceDelay", seconds: 172_800n },
    ],
    [
      "Change how long proposals can stay open",
      () => retype("Up to", "20"),
      { type: "SetMaxProposalTtl", seconds: 1_728_000n },
    ],
    [
      "Change who can be paid",
      () => user().click(screen.getByRole("checkbox")),
      { type: "SetAllowlistEnabled", enabled: false },
    ],
    [
      "Change the waiting period for payments in USDC",
      () => user().click(screen.getByRole("checkbox")),
      { type: "RemovePaymentTimelock", token: USDC },
    ],
    [
      "Stop payments to Nimbus Cloud",
      async () => {},
      { type: "SetRecipientAllowed", recipient: VENDORS.cloud.address, allowed: false },
    ],
    [
      "Add a recipient",
      () => user().type(screen.getByLabelText("Their address"), guest.address),
      { type: "SetRecipientAllowed", recipient: guest.address, allowed: true },
    ],
    ["Remove the Community grants budget", async () => {}, { type: "RemoveBudget", department: 4, token: USDC }],
    ["Stop payments in USDC", async () => {}, { type: "RemoveAssetPolicy", token: USDC }],
  ])("%s", async (button, fill, action) => {
    const backend = await openRules();
    await press(button);
    await fill();
    expect(await propose(backend)).toEqual(action);
  });
});

describe("deciding on a change the contract would refuse", () => {
  it("warns approvers before they approve", async () => {
    const backend = startDemo({ as: ada });
    // The contract accepts this as a proposal, and only refuses it at the end.
    const write = await backend.gateway.propose(NEBULA, {
      proposer: dev.address,
      action: { type: "SetGovernanceThreshold", threshold: 9 },
      ttl: 1_000_000n,
    });
    const { result } = await write.submit(async (x) => x);
    session.params.proposalId = result.toString();
    show(<ProposalDetailView />);
    expect(await screen.findByText(/As things stand, this can't be applied/)).toBeInTheDocument();
    cleanup();
    session.params.proposalId = await proposalId(backend, "Add Farah Idris as an approver");
    show(<ProposalDetailView />);
    await screen.findByText("What happens next");
    expect(screen.queryByText(/As things stand, this can't be applied/)).not.toBeInTheDocument();
  });
});
