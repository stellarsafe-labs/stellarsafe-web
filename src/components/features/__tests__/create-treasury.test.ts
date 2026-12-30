import { ROLE_BITS } from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import { TreasurySimulator } from "@/lib/contract/simulator";
import { EURC, PEOPLE, USDC } from "@/lib/demo/people";
import { soloWarnings } from "@/lib/treasury/warnings";
import {
  type Setup,
  firstProblem,
  preview,
  setupNames,
  startPolicy,
  startSetup,
  toInit,
} from "../create-treasury/setup";

const { ada, ben, chloe } = PEOPLE;
const { Proposer, Approver, Executor } = ROLE_BITS;
const token = (id: string, decimals = 7) => ({ id, details: { symbol: id === USDC ? "USDC" : "EURC", decimals } });
const names = { known: () => undefined, address: (a: string) => a, department: String };

const good: Setup = {
  ...startSetup(ada.address),
  name: "St Mary's Church",
  members: [
    { address: ada.address, name: "Ada", roles: Proposer | Approver | Executor },
    { address: ` ${ben.address} `, name: "", roles: Approver },
    { address: chloe.address, name: "", roles: Approver },
  ],
  tokens: [{ info: token(USDC), policy: { max: "5000", base: "1", levels: [{ from: "200", approvals: "2" }] } }],
  budgets: [{ name: "Building", token: USDC, limit: "1000.5", period: "CalendarQuarter" }],
  recipients: [{ address: PEOPLE.guest.address, name: "Roofer" }],
};
const LAST = 5;

describe("creating a treasury", () => {
  it("turns what was typed into the contract's starting state", () => {
    expect(firstProblem(good, LAST)).toBeUndefined();
    expect(toInit(good)).toEqual({
      members: [
        { address: ada.address, roles: 7 },
        { address: ben.address, roles: 2 },
        { address: chloe.address, roles: 2 },
      ],
      assetPolicies: [
        {
          token: USDC,
          policy: {
            maxAmount: 5000_0000000n,
            tiers: [
              { minAmount: 0n, approvals: 1 },
              { minAmount: 200_0000000n, approvals: 2 },
            ],
          },
        },
      ],
      budgets: [{ department: 1, token: USDC, budget: { limit: 1000_5000000n, period: { type: "CalendarQuarter" } } }],
      allowlistEnabled: true,
      allowlist: [PEOPLE.guest.address],
      governanceThreshold: 2,
      governanceDelay: 86_400n,
      maxProposalTtl: 2_592_000n,
    });
  });

  it("uses each token's own decimals", () => {
    const setup = { ...good, tokens: [{ ...good.tokens[0], info: token(USDC, 2) }] };
    expect(toInit(setup).assetPolicies[0].policy.maxAmount).toBe(500_000n);
    expect(toInit(setup).budgets[0].budget.limit).toBe(100_050n);
  });

  it("doesn't send recipients that were filled in and then switched off", () => {
    expect(toInit({ ...good, onlyApproved: false })).toMatchObject({ allowlistEnabled: false, allowlist: [] });
  });

  const members = (...roles: number[]) =>
    [ada, ben, chloe].slice(0, roles.length).map((p, i) => ({ address: p.address, name: "", roles: roles[i] }));
  const policy = (max: string, base: string, ...levels: [string, string][]) => [
    { info: token(USDC), policy: { max, base, levels: levels.map(([from, approvals]) => ({ from, approvals })) } },
  ];
  it.each<[string, Partial<Setup>, number, RegExp]>([
    ["no name", { name: " " }, 0, /name/],
    ["a wrong address", { members: [...good.members, { address: "G123", name: "", roles: 1 }] }, 0, /Member 4 needs/],
    ["the same member twice", { members: [...good.members, good.members[1]] }, 0, /Member 4 is already/],
    ["a member without a role", { members: members(7, 0) }, 0, /role for member 2/],
    ["nobody to carry out payments", { members: members(3, 2) }, 0, /at least one proposer/],
    ["no token", { tokens: [] }, 1, /at least one token/],
    ["an unfinished token", { tokens: policy("", "1") }, 1, /USDC/],
    ["more approvals than approvers", { tokens: policy("10", "4") }, 1, /3 approvers/],
    ["levels in the wrong order", { tokens: policy("10", "1", ["5", "2"], ["3", "3"]) }, 1, /higher amount/],
    ["a budget without an amount", { budgets: [{ ...good.budgets[0], limit: "" }] }, 2, /budget 1/],
    ["a budget in a removed token", { budgets: [{ ...good.budgets[0], token: EURC }] }, 2, /budget 1/],
    ["a wrong recipient", { recipients: [{ address: "x", name: "" }] }, 3, /Recipient 1 needs/],
    ["more approvals for rules than approvers", { approvals: "4" }, 4, /3 approvers/],
    ["a waiting period longer than proposals stay open", { wait: { value: "30", unit: "days" } }, 4, /shorter/],
    ["a missing number", { approvals: "" }, 4, /whole number/],
  ])("stops at the right step for %s", (_, change, step, text) => {
    const problem = firstProblem({ ...good, ...change }, LAST);
    expect(problem).toEqual({ step, text: expect.stringMatching(text) });
    // It isn't mentioned before the user gets there.
    if (step > 0) expect(firstProblem({ ...good, ...change }, step - 1)).toBeUndefined();
  });

  it("starts a new token with rules the members can meet", () => {
    expect(startPolicy(good).base).toBe("2");
    expect(startPolicy(startSetup(ada.address)).base).toBe("1");
  });

  it("previews exactly what the contract would hold", () => {
    const { state } = TreasurySimulator.deploy("", toInit(good), () => 0n);
    const view = preview(good);
    expect(view.members).toEqual(state.members);
    expect(view.config).toEqual(state.config);
    expect(view.recipients).toEqual(state.allowlist);
    expect(setupNames(good, names).department(1)).toBe("Building");
  });

  it("says what one person can do alone", () => {
    const typed = setupNames(good, names);
    expect(soloWarnings(preview(good), typed)).toEqual([
      "Ada can make payments below 200 USDC alone, without anyone else agreeing.",
    ]);
    const alone = { ...good, tokens: policy("50", "1"), approvals: "1" };
    expect(soloWarnings(preview(alone), typed)).toEqual([
      "Ada can make payments of up to 50 USDC and change any rule alone, without anyone else agreeing.",
    ]);
    expect(soloWarnings(preview({ ...good, tokens: policy("50", "2") }), typed)).toEqual([]);
  });
});
