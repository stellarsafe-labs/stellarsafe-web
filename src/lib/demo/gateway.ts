import type { Address, InitConfig, KnownAction, StellarSafeEvent } from "@stellarsafe/sdk";
import { Buffer } from "buffer";
import {
  type PreparedWrite,
  type ProposalView,
  type TokenInfo,
  type TreasuryGateway,
  TreasuryNotFoundError,
  type TreasuryView,
} from "@/lib/contract/gateway";
import { mentionedTokens } from "@/lib/contract/mentioned";
import { TreasurySimulator } from "@/lib/contract/simulator";
import { DEMO_TOKENS, demoContract } from "./people";
import { type DemoData, type DemoStore, type DemoTreasury, ledgerAt, randomHash, toSeconds } from "./store";

const tokenInfo = (id: Address): TokenInfo => ({ id, details: DEMO_TOKENS[id] });

/** Pretend network delay. */
const wait = (ms: number) => new Promise((done) => setTimeout(done, process.env.NODE_ENV === "test" ? 0 : ms));

/** Add the events of one transaction to a treasury's history. */
export function record(treasury: DemoTreasury, events: readonly StellarSafeEvent[], at: number, txHash: string) {
  const entries = events.map((event, i) => ({ id: `${txHash}-${i}`, at, ledger: ledgerAt(at), txHash, event }));
  treasury.history.unshift(...entries.reverse());
}

/** The treasury contract, simulated in the visitor's browser with the real contract's rules. */
export class DemoGateway implements TreasuryGateway {
  constructor(private readonly store: DemoStore) {}

  async getTreasury(id: Address): Promise<TreasuryView> {
    await wait(200);
    const { sim, state } = this.open(this.store.read(), id);
    const now = this.store.now();
    const view: TreasuryView = {
      id,
      config: state.config,
      members: state.members,
      independentExecutor: state.independentExecutor,
      assets: state.assets.map((token) => ({
        token,
        policy: state.policies[token],
        timelock: state.timelocks[token],
        info: tokenInfo(token),
        balance: state.balances[token] ?? 0n,
      })),
      otherTokens: mentionedTokens(state.proposals, state.assets).map(tokenInfo),
      budgets: Object.keys(state.budgets)
        .map((key) => {
          const [department, token] = key.split(":");
          return { department: Number(department), token, ...sim.getBudget(Number(department), token)! };
        })
        .sort((a, b) => a.department - b.department),
      recipients: state.allowlist,
      listsComplete: true,
      proposalCount: state.nextId,
      ledger: ledgerAt(now),
      ledgerTime: toSeconds(now),
    };
    return structuredClone(view);
  }

  async getToken(id: Address) {
    await wait(200);
    return tokenInfo(id);
  }

  async getProposals(id: Address): Promise<ProposalView[]> {
    await wait(200);
    const { sim, state } = this.open(this.store.read(), id);
    return state.proposals.map((p) => structuredClone({ proposal: p, state: sim.getProposalState(p.id) })).reverse();
  }

  async getProposal(id: Address, proposalId: bigint): Promise<ProposalView> {
    await wait(100);
    const { sim } = this.open(this.store.read(), id);
    return structuredClone({ proposal: sim.getProposal(proposalId), state: sim.getProposalState(proposalId) });
  }

  deploy(source: Address, init: InitConfig): Promise<PreparedWrite<Address>> {
    const id = demoContract(randomHash());
    return this.prepare(source, "deploy", (data) => {
      const sim = TreasurySimulator.deploy(id, init, this.ledgerTime);
      data.treasuries[id] = { state: sim.state, info: {}, texts: {}, history: [] };
      return { id, result: id, events: sim.events };
    });
  }

  propose(id: Address, params: { proposer: Address; action: KnownAction; ttl: bigint; metadataHash?: string }) {
    const { proposer, action, ttl, metadataHash } = params;
    return this.call(id, proposer, "propose", (sim) => sim.propose(proposer, action, ttl, metadataHash));
  }

  approve(id: Address, approver: Address, proposalId: bigint) {
    return this.call(id, approver, "approve", (sim) => sim.approve(approver, proposalId));
  }

  revokeApproval(id: Address, approver: Address, proposalId: bigint) {
    return this.call(id, approver, "revoke_approval", (sim) => sim.revokeApproval(approver, proposalId));
  }

  execute(id: Address, executor: Address, proposalId: bigint) {
    return this.call(id, executor, "execute", (sim) => sim.execute(executor, proposalId));
  }

  cancel(id: Address, caller: Address, proposalId: bigint) {
    return this.call(id, caller, "cancel", (sim) => sim.cancel(caller, proposalId));
  }

  pause(id: Address, guardian: Address) {
    return this.call(id, guardian, "pause", (sim) => sim.pause(guardian));
  }

  deposit(id: Address, from: Address, token: Address, amount: bigint) {
    return this.call(id, from, "deposit", (sim) => sim.deposit(from, token, amount));
  }

  private readonly ledgerTime = () => toSeconds(this.store.now());

  private open(data: DemoData, id: Address) {
    const treasury = data.treasuries[id];
    if (!treasury) throw new TreasuryNotFoundError(id);
    return { treasury, state: treasury.state, sim: new TreasurySimulator(treasury.state, this.ledgerTime) };
  }

  private call<T>(id: Address, source: Address, method: string, run: (sim: TreasurySimulator) => T) {
    return this.prepare(source, method, (data) => {
      const { treasury, sim } = this.open(data, id);
      const result = run(sim);
      treasury.state = sim.state;
      return { id, result, events: sim.events };
    });
  }

  /** Like the network: try it on a copy first, then run it again for real once it is signed. */
  private async prepare<T>(
    source: Address,
    method: string,
    run: (data: DemoData) => { id: Address; result: T; events: readonly StellarSafeEvent[] },
  ): Promise<PreparedWrite<T>> {
    await wait(300);
    const { result } = run(structuredClone(this.store.read()));
    return {
      result,
      fee: 0n,
      submit: async (sign, onStage) => {
        onStage?.("signing");
        // Not a transaction, so no real wallet could be tricked into sending it.
        await sign(Buffer.from(JSON.stringify({ network: "demo", method, source })).toString("base64"));
        onStage?.("submitting");
        await wait(900);
        // Another tab may have changed the treasury since, so what counts is what happens now.
        const done = run(this.store.read());
        const at = this.store.now();
        const hash = randomHash();
        record(this.store.read().treasuries[done.id], done.events, at, hash);
        this.store.save();
        return { hash, ledger: ledgerAt(at), result: done.result };
      },
    };
  }
}
