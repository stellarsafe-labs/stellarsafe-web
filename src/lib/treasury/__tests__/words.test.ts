import { type Action, ContractError, ContractErrorCode } from "@stellarsafe/sdk";
import { beforeAll, describe, expect, it } from "vitest";
import type { ProposalView, TreasuryView } from "@/lib/contract/gateway";
import { NEWCOMER, PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA, seedDemo } from "@/lib/demo/seed";
import { DemoStore } from "@/lib/demo/store";
import { demoBackend } from "../backend";
import { actionChanges, actionTitle, duration, list, money, per } from "../describe";
import { makeNames } from "../labels";
import { errorText, proposalStatus, timeLeft } from "../status";

const NOW = Date.UTC(2026, 11, 30, 12);
const names = makeNames({ addresses: {}, departments: {} }, NEBULA);
let view: TreasuryView;
let proposals: ProposalView[];
beforeAll(async () => {
  const { gateway } = demoBackend(new DemoStore(seedDemo, undefined, () => NOW));
  view = await gateway.getTreasury(NEBULA);
  proposals = await gateway.getProposals(NEBULA);
});

describe("plain words", () => {
  it("never rounds a duration", () => {
    expect([86_400n, 7n * 86_400n, 36n * 3600n, 90n, 0n].map(duration)).toEqual([
      "1 day",
      "7 days",
      "36 hours",
      "90 seconds",
      "0 seconds",
    ]);
  });
  it("names budget periods", () => {
    expect(per({ type: "CalendarMonth" })).toBe("per month");
    expect(per({ type: "Fixed", seconds: 7n * 86_400n } as never)).toBe("every 7 days");
  });
  it("joins lists", () => {
    expect([list([]), list(["a"]), list(["a", "b"]), list(["a", "b", "c"])]).toEqual([
      "",
      "a",
      "a and b",
      "a, b and c",
    ]);
  });
  it("shows every decimal of an amount, and raw units when the decimals are unknown", () => {
    expect(money(view, USDC, 1_0000001n)).toBe("1.0000001 USDC");
    expect(money(view, VENDORS.cloud.address, 5n)).toMatch(/^5 units of G/);
  });
  it("counts down precisely enough to be useful", () => {
    expect([-5, 1, 59_000, 200_000, 50_400_000, 3 * 86_400_000 + 5000].map(timeLeft)).toEqual([
      "0 s",
      "1 s",
      "59 s",
      "3 min 20 s",
      "14 h 0 min",
      "3 days",
    ]);
  });
});

describe("rule changes", () => {
  it.each<[string, Action, { before?: string; after: string }]>([
    [
      "Change Ben Lindqvist's roles to approver and executor",
      { type: "UpdateMember", member: PEOPLE.ben.address, roles: 6 },
      { before: "approver", after: "approver and executor" },
    ],
    [
      "Remove Eve Tanaka",
      { type: "RemoveMember", member: PEOPLE.eve.address },
      { before: "guardian", after: "not a member" },
    ],
    [
      "Require 3 approvals for rule changes",
      { type: "SetGovernanceThreshold", threshold: 3 },
      { before: "2", after: "3" },
    ],
    [
      "Set the Marketing budget to 5,000 USDC per month",
      {
        type: "SetBudget",
        department: 2,
        token: USDC,
        budget: { limit: 5000_0000000n, period: { type: "CalendarMonth" } },
      },
      { before: "4,000 USDC per month", after: "5,000 USDC per month" },
    ],
    [
      "Wait 2 days before paying 1,000 USDC or more",
      { type: "SetPaymentTimelock", token: USDC, timelock: { delayFrom: 1000_0000000n, delay: 172_800n } },
      { before: "1 day, from 5,000 USDC", after: "2 days, from 1,000 USDC" },
    ],
    [
      "Allow payments to any address",
      { type: "SetAllowlistEnabled", enabled: false },
      { before: "approved recipients only", after: "any address" },
    ],
    [
      "Require someone who didn't approve to carry out a proposal",
      { type: "SetIndependentExecutor", enabled: true },
      { before: "yes", after: "no" },
    ],
  ])("%s", (title, action, change) => {
    expect(actionTitle(action, { view, names })).toBe(title);
    expect(actionChanges(action, { view, names })[0]).toMatchObject(change);
  });

  it("compares approval levels range by range, also when the ranges moved", () => {
    const policy = {
      maxAmount: 20_000_0000000n,
      tiers: [
        { minAmount: 0n, approvals: 1 },
        { minAmount: 1000_0000000n, approvals: 3 },
      ],
    };
    expect(actionChanges({ type: "SetAssetPolicy", token: USDC, policy }, { view, names })).toEqual([
      { label: "Largest payment", before: "20,000 USDC", after: "20,000 USDC" },
      { label: "Below 500 USDC", before: "1 approval", after: "1 approval" },
      { label: "500 USDC to just below 1,000 USDC", before: "2 approvals", after: "1 approval" },
      { label: "1,000 USDC to just below 5,000 USDC", before: "2 approvals", after: "3 approvals" },
      { label: "5,000 USDC or more", before: "3 approvals", after: "3 approvals" },
    ]);
  });

  it("doesn't claim there was no budget when the list may be incomplete", () => {
    const action: Action = { type: "RemoveBudget", department: 9, token: USDC };
    expect(actionChanges(action, { view, names })[0].before).toBe("none");
    expect(actionChanges(action, { view: { ...view, listsComplete: false }, names })[0].before).toBeUndefined();
  });
});

describe("proposalStatus", () => {
  const find = (blocker: string) => proposals.find((p) => p.state.blockedBy?.name === blocker)!;
  const status = (p: ProposalView, v = view, now = NOW) => proposalStatus(v, p, names, now);

  it("becomes ready when the countdown ends, without waiting for the next read", () => {
    const waiting = find("TimelockActive");
    const { readyAt } = status(waiting);
    expect(status(waiting).stage).toBe("waiting");
    expect(status(waiting, view, readyAt! - 1).stage).toBe("waiting");
    expect(status(waiting, view, readyAt!).stage).toBe("ready");
  });

  it("closes when its time is up, without waiting for the next read", () => {
    const open = find("InsufficientApprovals");
    expect(status(open)).toMatchObject({ stage: "approving", open: true });
    const expiresAt = Number(open.proposal.expiresAt) * 1000;
    expect(status(open, view, expiresAt)).toMatchObject({ stage: "expired", open: false });
  });

  it("tells a used-up budget from a payment that is too large for the whole budget", () => {
    const over = find("BudgetExceeded");
    expect(status(over).reason).toMatch(/^Only .* is left in the Operations budget\. The budget starts again on/);
    const small = { ...view, budgets: view.budgets.map((b) => ({ ...b, limit: 1000_0000000n })) };
    expect(status(over, small).reason).toBe("It is more than the whole Operations budget of 1,000 USDC.");
  });

  it("still says something useful about a blocker this version doesn't know", () => {
    const p = find("BudgetExceeded");
    const odd = { ...p, state: { ...p.state, blockedBy: { code: 999, name: undefined, message: "Error 999" } } };
    expect(status(odd as never)).toMatchObject({ stage: "blocked", reason: "Error 999" });
  });
});

describe("errorText", () => {
  it("explains contract errors, including the token contract's", () => {
    expect(errorText(new ContractError(ContractErrorCode.Unauthorized))).not.toMatch(/#|\d{3}/);
    expect(errorText(new ContractError(10))).toBe("The treasury doesn't hold enough of this token.");
    expect(errorText("odd")).toBe("Something went wrong.");
  });
});

describe("names", () => {
  it("prefers a name given in this browser, and never shows a bare number", () => {
    const mine = makeNames(
      { addresses: { [NEWCOMER.address]: "Farah" }, departments: { [NEBULA]: { 2: "Ads" } } },
      NEBULA,
    );
    expect(mine.address(NEWCOMER.address)).toBe("Farah");
    expect([mine.department(2), mine.department(1), mine.department(9)]).toEqual([
      "Ads",
      "Engineering",
      "Department 9",
    ]);
    expect(mine.known(NEBULA)).toBeUndefined();
  });
});
