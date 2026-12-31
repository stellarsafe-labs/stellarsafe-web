import type {
  Address,
  AssetRules,
  BudgetStatus,
  Config,
  InitConfig,
  KnownAction,
  Member,
  Proposal,
  ProposalState,
} from "@stellarsafe/sdk";

export interface TokenInfo {
  id: Address;
  /** Undefined when the token contract could not be read. Never guess: amounts would be wrong. */
  details?: { symbol: string; decimals: number };
}

export interface TreasuryAsset extends AssetRules {
  info: TokenInfo;
  /** Undefined when the token contract could not be read. */
  balance?: bigint;
}

export interface TreasuryBudget extends BudgetStatus {
  department: number;
  token: Address;
}

/** There is no treasury contract at this address. */
export class TreasuryNotFoundError extends Error {
  override readonly name = "TreasuryNotFoundError";
  constructor(readonly id: Address) {
    super("There is no StellarSafe treasury at this address on this network.");
  }
}

/** Everything the chain says about a treasury, read at about the same time. */
export interface TreasuryView {
  id: Address;
  config: Config;
  members: readonly Member[];
  independentExecutor: boolean;
  assets: TreasuryAsset[];
  /** Tokens without payment rules that a proposal or budget mentions, so their amounts can be shown. */
  otherTokens: TokenInfo[];
  /**
   * The contract can confirm a budget or an allowed recipient, but can't list them. These are the
   * ones we knew to ask about. When `listsComplete` is false there may be more: say so.
   */
  budgets: TreasuryBudget[];
  recipients: Address[];
  listsComplete: boolean;
  proposalCount: bigint;
  ledger: number;
  /** Ledger time in Unix seconds. The contract uses this, not the user's clock. */
  ledgerTime: bigint;
}

export interface ProposalView {
  proposal: Proposal;
  state: ProposalState;
}

export type SubmitStage = "signing" | "submitting";

export interface WriteReceipt<T> {
  hash: string;
  ledger: number;
  result: T;
}

/** Signs a transaction with the user's wallet. */
export type SignTransaction = (xdr: string) => Promise<string>;

/**
 * A write that was simulated but not signed. Show `result` and `fee` to the user first; nothing is
 * sent until `submit`.
 */
export interface PreparedWrite<T> {
  result: T;
  /** Total fee in stroops (0.0000001 XLM). */
  fee: bigint;
  submit(sign: SignTransaction, onStage?: (stage: SubmitStage) => void): Promise<WriteReceipt<T>>;
}

/**
 * The treasury contract, as the screens see it. Implemented by the real contract and by the demo.
 *
 * Preparing a write throws the SDK's `ContractError` when the contract would reject it, before
 * anything is signed.
 */
export interface TreasuryGateway {
  getTreasury(id: Address): Promise<TreasuryView>;
  /** Look up a token by its contract address. Without `details`, it is not a token we can read. */
  getToken(id: Address): Promise<TokenInfo>;
  /** All proposals the contract still has, newest first. */
  getProposals(id: Address): Promise<ProposalView[]>;
  getProposal(id: Address, proposalId: bigint): Promise<ProposalView>;

  /** `source` pays the fee and gets no special rights. The result is the new treasury's id. */
  deploy(source: Address, init: InitConfig): Promise<PreparedWrite<Address>>;
  propose(
    id: Address,
    params: { proposer: Address; action: KnownAction; ttl: bigint; metadataHash?: string },
  ): Promise<PreparedWrite<bigint>>;
  /** The result is how many approvals then count. */
  approve(id: Address, approver: Address, proposalId: bigint): Promise<PreparedWrite<number>>;
  revokeApproval(id: Address, approver: Address, proposalId: bigint): Promise<PreparedWrite<void>>;
  execute(id: Address, executor: Address, proposalId: bigint): Promise<PreparedWrite<void>>;
  /** Withdraw your own proposal, or veto one as a guardian. */
  cancel(id: Address, caller: Address, proposalId: bigint): Promise<PreparedWrite<void>>;
  pause(id: Address, guardian: Address): Promise<PreparedWrite<void>>;
  deposit(id: Address, from: Address, token: Address, amount: bigint): Promise<PreparedWrite<void>>;
}
