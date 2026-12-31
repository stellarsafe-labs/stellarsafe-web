import {
  type InitConfig,
  type KnownAction,
  type StellarSafeClient,
  StellarSafeError,
  ValidationError,
} from "@stellarsafe/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type KnownEntries, LiveGateway } from "../live-gateway";
import { CONTRACT_RELEASE } from "../release";
import { TreasurySimulator } from "../simulator";

const DAY = 86_400n;
const NOW = 1_792_065_600n;
const init: InitConfig = {
  members: [
    { address: "alice", roles: 7 },
    { address: "bob", roles: 2 },
  ],
  governanceThreshold: 1,
  governanceDelay: 0n,
  maxProposalTtl: 30n * DAY,
  allowlistEnabled: true,
  allowlist: ["vendor", "landlord"],
  assetPolicies: [{ token: "usdc", policy: { maxAmount: 1000n, tiers: [{ minAmount: 0n, approvals: 1 }] } }],
  budgets: [1, 2, 3].map((department) => ({
    department,
    token: "usdc",
    budget: { limit: 500n, period: { type: "CalendarMonth" } },
  })),
};
const pay = (to: string, department: number): KnownAction => ({
  type: "Payment",
  token: "usdc",
  to,
  amount: 10n,
  department,
});

let sim: TreasurySimulator;
const signTx = vi.fn<(signer: { signTransaction(xdr: string): Promise<{ signedTxXdr: string }> }) => Promise<string>>();
const prepared = <T>(result: T) => ({
  result,
  fee: { total: "1234" },
  sign: signTx,
  submit: vi.fn(async () => ({ hash: "abc", ledger: 9, result })),
});

/** The SDK's client, answering from the simulator instead of an RPC server. */
const treasury = {
  assertCompatible: vi.fn(async () => {}),
  getSnapshot: async () => ({
    config: sim.state.config,
    members: sim.state.members,
    independentExecutor: false,
    assets: sim.state.assets.map((token) => ({ token, policy: sim.state.policies[token], timelock: undefined })),
    balances: [{ token: "usdc", balance: 700n }],
    proposalCount: sim.state.nextId,
    recentProposals: sim.state.proposals.slice(-50),
    ledger: 8,
  }),
  getBudget: async (department: number, token: string) => sim.getBudget(department, token),
  isRecipientAllowed: async (r: string) => sim.state.allowlist.includes(r),
  getProposalCount: async () => sim.state.nextId,
  listProposals: async ({ start }: { start: bigint }) =>
    sim.state.proposals.filter((p) => p.id >= start && p.id < start + 50n),
  getProposalState: vi.fn(async (id: bigint) => sim.getProposalState(id)),
  approve: async ({ approver, proposalId }: { approver: string; proposalId: bigint }) =>
    prepared(sim.approve(approver, proposalId)),
};
const deployTreasury = vi.fn(async () => prepared("CNEW"));
const client = {
  treasury: () => treasury,
  getLedgerTime: async () => ({ sequence: 8, closeTime: NOW }),
  deployTreasury,
} as unknown as StellarSafeClient;

const gateway = (listEntries?: () => Promise<KnownEntries>) =>
  new LiveGateway({
    client,
    tokens: { get: async (id) => ({ id, details: { symbol: "USDC", decimals: 7 } }) },
    listEntries,
  });

beforeEach(() => {
  vi.clearAllMocks();
  sim = TreasurySimulator.deploy("treasury", init, () => NOW);
  signTx.mockImplementation(async (signer) => (await signer.signTransaction("XDR")).signedTxXdr);
});

describe("budgets and recipients", () => {
  it("come from the indexer's list, with every value read from the chain", async () => {
    const view = await gateway(async () => ({
      budgets: [2, 1, 3, 9].map((department) => ({ department, token: "usdc" })),
      recipients: ["vendor", "landlord", "not-allowed"],
      complete: true,
    })).getTreasury("treasury");
    // Department 9 and "not-allowed" are wrong in the index: the chain does not confirm them.
    expect(view.budgets.map((b) => [b.department, b.limit])).toEqual([
      [1, 500n],
      [2, 500n],
      [3, 500n],
    ]);
    expect(view.recipients).toEqual(["vendor", "landlord"]);
    expect(view.listsComplete).toBe(true);
  });

  it("are found in proposals when the API is down, and marked as possibly incomplete", async () => {
    sim.propose("alice", pay("vendor", 2), DAY);
    sim.propose("alice", pay("vendor", 2), DAY);
    const view = await gateway(() => Promise.reject(new Error("down"))).getTreasury("treasury");
    expect(view.budgets.map((b) => b.department)).toEqual([2]);
    expect(view.recipients).toEqual(["vendor"]);
    expect(view.listsComplete).toBe(false);
    expect(view.assets[0]).toMatchObject({ token: "usdc", balance: 700n, info: { details: { decimals: 7 } } });
  });
});

describe("reading", () => {
  it("refuses a contract version the SDK does not support", async () => {
    treasury.assertCompatible.mockRejectedValueOnce(new ValidationError("version 9"));
    await expect(gateway().getTreasury("treasury")).rejects.toThrow("version 9");
  });

  it("lists every page of proposals, newest first, and only asks for the state of open ones", async () => {
    for (let i = 0; i < 120; i++) sim.propose("alice", pay("vendor", 1), DAY);
    sim.cancel("alice", 5n);
    sim.state.proposals = sim.state.proposals.filter((p) => p.id !== 7n); // pruned
    const list = await gateway().getProposals("treasury");
    expect(list).toHaveLength(119);
    expect([list[0].proposal.id, list.at(-1)!.proposal.id]).toEqual([119n, 0n]);
    expect(list.find((p) => p.proposal.id === 5n)!.state.status).toBe("Cancelled");
    expect(treasury.getProposalState).toHaveBeenCalledTimes(118);
  });
});

describe("writing", () => {
  it("shows the result and fee before asking for a signature", async () => {
    sim.propose("alice", pay("vendor", 1), DAY);
    const write = await gateway().approve("treasury", "bob", 0n);
    expect([write.result, write.fee]).toEqual([1, 1234n]);
    expect(signTx).not.toHaveBeenCalled();

    const stages: string[] = [];
    const receipt = await write.submit(
      async (xdr) => `signed ${xdr}`,
      (s) => stages.push(s),
    );
    expect(stages).toEqual(["signing", "submitting"]);
    expect(receipt).toEqual({ hash: "abc", ledger: 9, result: 1 });
  });

  it("reports the wallet's own error when the user rejects", async () => {
    sim.propose("alice", pay("vendor", 1), DAY);
    signTx.mockImplementation(async (signer) => {
      try {
        return (await signer.signTransaction("XDR")).signedTxXdr;
      } catch (cause) {
        throw new StellarSafeError("SIGNING_FAILED", "Signer threw", { cause });
      }
    });
    const write = await gateway().approve("treasury", "bob", 0n);
    const rejected = new Error("You rejected the request");
    await expect(write.submit(() => Promise.reject(rejected))).rejects.toBe(rejected);
  });

  it("deploys the pinned contract release directly, without a factory", async () => {
    expect((await gateway().deploy("alice", init)).result).toBe("CNEW");
    expect(deployTreasury).toHaveBeenCalledWith({ wasmHash: CONTRACT_RELEASE.wasmHash, init }, { source: "alice" });
  });
});
