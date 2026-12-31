import { ROLE_BITS } from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import { EURC, NEWCOMER, PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA, seedDemo } from "@/lib/demo/seed";
import { DemoStore } from "@/lib/demo/store";
import { demoBackend } from "../backend";
import { type Change, changeProblem, isUnchanged, losesApprovals } from "../changes";
import { makeNames } from "../labels";

const NOW = Date.UTC(2026, 11, 30, 12);
const { ada, ben, chloe, dev, eve } = PEOPLE;
const { Proposer, Approver, Executor, Guardian } = ROLE_BITS;
const usd = (n: number) => BigInt(n) * 10_000_000n;
const sign = async (xdr: string) => xdr;
const DAY = 86_400n;

const open = () => {
  const demo = new DemoStore(seedDemo, undefined, () => NOW);
  return { demo, ...demoBackend(demo) };
};

/** Take a change all the way: propose, approve, wait, and carry it out. */
async function carryOut(changes: Change[]) {
  const { demo, gateway } = open();
  for (const action of changes) {
    const write = await gateway.propose(NEBULA, { proposer: dev.address, action, ttl: 14n * DAY });
    const id = (await write.submit(sign)).result;
    for (const by of [ada, ben]) await (await gateway.approve(NEBULA, by.address, id)).submit(sign);
    demo.skip(86_400_000);
    await (await gateway.execute(NEBULA, ada.address, id)).submit(sign);
  }
}

describe("changeProblem", () => {
  // Each change, and whether the contract carries it out in the sample treasury.
  it.each<[string, Change, boolean]>([
    ["add a member", { type: "AddMember", member: NEWCOMER.address, roles: Approver }, true],
    ["add someone who is a member", { type: "AddMember", member: ben.address, roles: Approver }, false],
    ["remove the guardian", { type: "RemoveMember", member: eve.address }, true],
    ["remove one of three proposer-approvers", { type: "RemoveMember", member: dev.address }, false],
    ["remove an approver that the top level needs", { type: "RemoveMember", member: ben.address }, false],
    ["take approval rights away", { type: "UpdateMember", member: ben.address, roles: Guardian }, false],
    ["give more roles", { type: "UpdateMember", member: chloe.address, roles: Proposer | Executor }, true],
    ["as many approvals as approvers", { type: "SetGovernanceThreshold", threshold: 3 }, true],
    ["more approvals than approvers", { type: "SetGovernanceThreshold", threshold: 4 }, false],
    ["a waiting period as long as proposals stay open", { type: "SetGovernanceDelay", seconds: 30n * DAY }, false],
    ["shorter proposals than the waiting period", { type: "SetMaxProposalTtl", seconds: DAY }, false],
    ["shorter proposals", { type: "SetMaxProposalTtl", seconds: 20n * DAY }, true],
    ["a separate executor", { type: "SetIndependentExecutor", enabled: true }, false],
    [
      "a level that needs too many approvals",
      {
        type: "SetAssetPolicy",
        token: USDC,
        policy: { maxAmount: usd(100), tiers: [{ minAmount: 0n, approvals: 4 }] },
      },
      false,
    ],
    [
      "a new token",
      { type: "SetAssetPolicy", token: EURC, policy: { maxAmount: usd(9), tiers: [{ minAmount: 0n, approvals: 1 }] } },
      true,
    ],
    ["remove a budget", { type: "RemoveBudget", department: 1, token: USDC }, true],
    ["remove a budget that isn't there", { type: "RemoveBudget", department: 9, token: USDC }, false],
    ["remove the waiting period", { type: "RemovePaymentTimelock", token: USDC }, true],
    [
      "stop paying a recipient",
      { type: "SetRecipientAllowed", recipient: VENDORS.cloud.address, allowed: false },
      true,
    ],
  ])("predicts what the contract does: %s", async (_, action, works) => {
    const { gateway } = open();
    const problem = changeProblem(await gateway.getTreasury(NEBULA), action);
    const outcome = await carryOut([action]).then(
      () => true,
      () => false,
    );
    expect(outcome).toBe(works);
    expect(problem === undefined).toBe(works);
  });

  it("explains it in plain words", async () => {
    const view = await open().gateway.getTreasury(NEBULA);
    expect(changeProblem(view, { type: "RemoveMember", member: ben.address })).toBe(
      "There would be 2 approvers, but some proposals would need more approvals than that.",
    );
  });

  it("does not object to removing a budget it may just not know of", async () => {
    const view = { ...(await open().gateway.getTreasury(NEBULA)), listsComplete: false };
    expect(changeProblem(view, { type: "RemoveBudget", department: 9, token: USDC })).toBeUndefined();
  });

  it("leaves actions it can't judge to the contract", async () => {
    const view = await open().gateway.getTreasury(NEBULA);
    expect(changeProblem(view, { type: "Unknown", name: "New" } as never)).toBeUndefined();
  });
});

describe("isUnchanged", () => {
  it("notices a change that changes nothing", async () => {
    const view = await open().gateway.getTreasury(NEBULA);
    const context = { view, names: makeNames({ addresses: {}, departments: {} }, NEBULA) };
    const same = (action: Change) => isUnchanged(context, action);
    expect(same({ type: "SetGovernanceThreshold", threshold: 2 })).toBe(true);
    expect(same({ type: "SetGovernanceThreshold", threshold: 3 })).toBe(false);
    expect(same({ type: "UpdateMember", member: ben.address, roles: Approver })).toBe(true);
    expect(same({ type: "SetAssetPolicy", token: USDC, policy: view.assets[0].policy })).toBe(true);
    const cloud = VENDORS.cloud.address;
    expect(same({ type: "SetRecipientAllowed", recipient: cloud, allowed: true })).toBe(true);
    expect(same({ type: "SetRecipientAllowed", recipient: cloud, allowed: false })).toBe(false);
  });
});

describe("losesApprovals", () => {
  it.each<[string, Change]>([
    ["a member change", { type: "RemoveMember", member: eve.address }],
    ["a budget change", { type: "RemoveBudget", department: 4, token: USDC }],
  ])("lists exactly the proposals the contract resets after %s", async (_, action) => {
    const { demo, gateway } = open();
    const before = await gateway.getProposals(NEBULA);
    const predicted = losesApprovals(action, before).map((p) => p.proposal.id);

    const { result: id } = await (
      await gateway.propose(NEBULA, { proposer: dev.address, action, ttl: 14n * DAY })
    ).submit(sign);
    for (const by of [ada, ben]) await (await gateway.approve(NEBULA, by.address, id)).submit(sign);
    demo.skip(86_400_000);
    await (await gateway.execute(NEBULA, ada.address, id)).submit(sign);

    const after = await gateway.getProposals(NEBULA);
    const reset = before
      .filter((p) => p.state.status === "Pending" && p.state.approvals > 0)
      .filter((p) => after.find((a) => a.proposal.id === p.proposal.id)!.state.approvals === 0)
      .map((p) => p.proposal.id);
    expect(predicted.length).toBeGreaterThan(0);
    expect(predicted).toEqual(reset);
  });
});
