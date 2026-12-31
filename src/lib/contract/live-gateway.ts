import {
  type Address,
  type InitConfig,
  type KnownAction,
  LIMITS,
  type PreparedTransaction,
  type Proposal,
  StellarSafeClient,
  type StellarSafeError,
  type TreasuryClient,
  describeContractError,
  isStellarSafeError,
} from "@stellarsafe/sdk";
import {
  type PreparedWrite,
  type ProposalView,
  type SignTransaction,
  type SubmitStage,
  type TokenInfo,
  type TreasuryBudget,
  type TreasuryGateway,
  TreasuryNotFoundError,
  type TreasuryView,
} from "./gateway";
import { mentionedTokens } from "./mentioned";
import { CONTRACT_RELEASE } from "./release";

/** What an indexer knows of the entries the contract can't list. */
export interface KnownEntries {
  budgets: { department: number; token: Address }[];
  recipients: Address[];
  complete: boolean;
}

export interface LiveGatewayOptions {
  client: StellarSafeClient;
  tokens: { get(id: Address): Promise<TokenInfo> };
  /** Usually stellarsafe-api. It only says what to look up; every value shown is read from the chain. */
  listEntries?: (treasuryId: Address) => Promise<KnownEntries>;
}

const unique = <T>(values: T[], key: (v: T) => string) => [...new Map(values.map((v) => [key(v), v])).values()];

/** Budgets and recipients that proposals mention, for when there is no indexer. */
function mentionedIn(proposals: readonly Proposal[]): Omit<KnownEntries, "complete"> {
  const budgets: KnownEntries["budgets"] = [];
  const recipients: Address[] = [];
  for (const { action } of proposals) {
    if (action.type === "Payment" || action.type === "SetBudget") {
      budgets.push({ department: action.department, token: action.token });
    }
    if (action.type === "Payment") recipients.push(action.to);
    if (action.type === "SetRecipientAllowed") recipients.push(action.recipient);
  }
  return { budgets, recipients };
}

/** The real treasury contract, through @stellarsafe/sdk. */
export class LiveGateway implements TreasuryGateway {
  constructor(private readonly options: LiveGatewayOptions) {}

  async getTreasury(id: Address): Promise<TreasuryView> {
    const { client, tokens, listEntries } = this.options;
    const treasury = client.treasury(id);
    const [snapshot, listed, time] = await Promise.all([
      this.checkExists(treasury, id).then(() => treasury.getSnapshot()),
      // The treasury must stay usable while the API is down.
      listEntries?.(id).catch(() => undefined),
      client.getLedgerTime(),
    ]);

    const mentioned = mentionedIn(snapshot.recentProposals);
    const budgetKeys = unique([...(listed?.budgets ?? []), ...mentioned.budgets], (b) => `${b.department}:${b.token}`);
    const candidates = [...new Set([...(listed?.recipients ?? []), ...mentioned.recipients])];
    const others = mentionedTokens(
      snapshot.recentProposals,
      snapshot.assets.map((a) => a.token),
    );
    const [budgets, allowed, infos, otherTokens] = await Promise.all([
      Promise.all(
        budgetKeys.map(async (key): Promise<TreasuryBudget | undefined> => {
          const status = await treasury.getBudget(key.department, key.token);
          return status && { ...status, ...key };
        }),
      ),
      Promise.all(candidates.map((r) => treasury.isRecipientAllowed(r))),
      Promise.all(snapshot.assets.map((a) => tokens.get(a.token))),
      Promise.all(others.map((t) => tokens.get(t))),
    ]);

    return {
      id,
      config: snapshot.config,
      members: snapshot.members,
      independentExecutor: snapshot.independentExecutor,
      assets: snapshot.assets.map((asset, i) => ({
        ...asset,
        info: infos[i],
        balance: snapshot.balances.find((b) => b.token === asset.token)?.balance,
      })),
      otherTokens,
      budgets: budgets.filter((b) => b !== undefined).sort((a, b) => a.department - b.department),
      recipients: candidates.filter((_, i) => allowed[i]),
      listsComplete: listed?.complete ?? false,
      proposalCount: snapshot.proposalCount,
      ledger: snapshot.ledger,
      ledgerTime: time.closeTime,
    };
  }

  getToken(id: Address) {
    return this.options.tokens.get(id);
  }

  async getProposals(id: Address): Promise<ProposalView[]> {
    const treasury = this.options.client.treasury(id);
    const count = await treasury.getProposalCount();
    const starts: bigint[] = [];
    for (let start = 0n; start < count; start += BigInt(LIMITS.maxPage)) starts.push(start);
    // Pages can be short, because pruned proposals are left out. The count says when to stop.
    const pages = await Promise.all(starts.map((start) => treasury.listProposals({ start })));
    const proposals = pages.flat().reverse();
    return Promise.all(proposals.map((p) => this.withState(treasury, p)));
  }

  async getProposal(id: Address, proposalId: bigint): Promise<ProposalView> {
    const treasury = this.options.client.treasury(id);
    return this.withState(treasury, await treasury.getProposal(proposalId));
  }

  async deploy(source: Address, init: InitConfig) {
    const { client } = this.options;
    return this.prepare(source, () => client.deployTreasury({ wasmHash: CONTRACT_RELEASE.wasmHash, init }, { source }));
  }

  propose(id: Address, params: { proposer: Address; action: KnownAction; ttl: bigint; metadataHash?: string }) {
    return this.prepare(params.proposer, () => this.options.client.treasury(id).propose(params));
  }

  approve(id: Address, approver: Address, proposalId: bigint) {
    return this.prepare(approver, () => this.options.client.treasury(id).approve({ approver, proposalId }));
  }

  revokeApproval(id: Address, approver: Address, proposalId: bigint) {
    return this.prepare(approver, () => this.options.client.treasury(id).revokeApproval({ approver, proposalId }));
  }

  execute(id: Address, executor: Address, proposalId: bigint) {
    return this.prepare(executor, () => this.options.client.treasury(id).execute({ executor, proposalId }));
  }

  cancel(id: Address, caller: Address, proposalId: bigint) {
    return this.prepare(caller, () => this.options.client.treasury(id).cancel({ caller, proposalId }));
  }

  pause(id: Address, guardian: Address) {
    return this.prepare(guardian, () => this.options.client.treasury(id).pause({ guardian }));
  }

  deposit(id: Address, from: Address, token: Address, amount: bigint) {
    return this.prepare(from, () => this.options.client.treasury(id).deposit({ from, token, amount }));
  }

  /** Reading the storage version only fails when there is no treasury contract to read it from. */
  private async checkExists(treasury: TreasuryClient, id: Address) {
    try {
      await treasury.assertCompatible();
    } catch (error) {
      if (isStellarSafeError(error) && error.code === "SIMULATION_FAILED") throw new TreasuryNotFoundError(id);
      throw error;
    }
  }

  /** Closed proposals can't change, so only open ones need another call. */
  private async withState(treasury: TreasuryClient, proposal: Proposal): Promise<ProposalView> {
    if (proposal.status === "Pending") return { proposal, state: await treasury.getProposalState(proposal.id) };
    return {
      proposal,
      state: {
        status: proposal.status,
        approvals: proposal.approvals.length,
        required: 0,
        readyAt: proposal.readyAt,
        blockedBy: { code: 301, name: "ProposalNotPending", message: describeContractError("ProposalNotPending") },
      },
    };
  }

  private async prepare<T>(source: Address, build: () => Promise<PreparedTransaction<T>>): Promise<PreparedWrite<T>> {
    const tx = await build();
    return {
      result: tx.result,
      fee: BigInt(tx.fee.total),
      async submit(sign: SignTransaction, onStage?: (stage: SubmitStage) => void) {
        onStage?.("signing");
        let signed: string;
        try {
          // The SDK refuses a signature on any transaction other than the one it simulated.
          signed = await tx.sign({
            address: source,
            signTransaction: async (xdr) => ({ signedTxXdr: await sign(xdr) }),
          });
        } catch (error) {
          throw walletCause(error);
        }
        onStage?.("submitting");
        const { hash, ledger, result } = await tx.submit(signed);
        return { hash, ledger, result };
      },
    };
  }
}

/** The wallet's own error, such as "you rejected this", says more than the SDK's wrapper around it. */
function walletCause(error: unknown): unknown {
  const wrapped = isStellarSafeError(error) ? (error as StellarSafeError) : undefined;
  return wrapped?.code === "SIGNING_FAILED" && wrapped.cause instanceof Error ? wrapped.cause : error;
}
