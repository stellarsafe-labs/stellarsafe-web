import {
  type Action,
  type Address,
  type AssetPolicy,
  type Budget,
  type BudgetStatus,
  type Config,
  ContractError,
  ContractErrorCode,
  type ContractErrorName,
  type InitConfig,
  type KnownAction,
  LIMITS,
  type Member,
  type Payment,
  type PaymentTimelock,
  type Proposal,
  type ProposalState,
  type RoleName,
  type StellarSafeEvent,
  actionDelay,
  budgetWindow,
  describeContractError,
  hasRole,
  requiredApprovals,
  toRoleMask,
} from "@stellarsafe/sdk";
import type { TokenInfo, TreasuryView } from "./gateway";
import { mentionedTokens } from "./mentioned";

/**
 * An in-memory copy of the `stellarsafe-contracts` treasury (v0.1.0-rc.1), for demo mode.
 *
 * It follows the Rust source check by check and in the same order, so a call fails with the same
 * error it would fail with on chain. `__tests__/simulator.test.ts` replays cases from the
 * contract's own tests and from its testnet run. The contract stays the authority: when it
 * changes, change this file and those cases, never the other way round.
 */

/** Everything the contract stores, plus the token balances it would hold. Plain data, so it can be cloned and saved. */
export interface TreasuryState {
  id: Address;
  config: Config;
  members: Member[];
  /** Tokens with a policy, in the order they were added. */
  assets: Address[];
  policies: Record<Address, AssetPolicy>;
  timelocks: Record<Address, PaymentTimelock>;
  /** Keyed by {@link budgetKey}. */
  budgets: Record<string, Budget>;
  usage: Record<string, { window: bigint; spent: bigint }>;
  /** Approval epoch of payments, per token. */
  epochs: Record<Address, number>;
  allowlist: Address[];
  independentExecutor: boolean;
  proposals: Proposal[];
  nextId: bigint;
  balances: Record<Address, bigint>;
}

export const budgetKey = (department: number, token: Address) => `${department}:${token}`;

/** Code the Stellar Asset Contract fails with when a balance is too low. */
const TOKEN_BALANCE_TOO_LOW = 10;

function fail(name: ContractErrorName): never {
  throw new ContractError(ContractErrorCode[name]);
}

const isDefined = <T>(v: T | undefined): v is T => v !== undefined;
const max = (values: number[]) => values.reduce((a, b) => Math.max(a, b), 0);

/* ------------------------------------------------------------------ */
/* Validation (governance.rs, policy.rs)                               */
/* ------------------------------------------------------------------ */

function checkRoles(state: Pick<TreasuryState, "id">, member: Address, roles: number) {
  if (member === state.id) fail("InvalidMember");
  if (!Number.isInteger(roles) || roles < 1 || roles > 15) fail("InvalidRoles");
}

function checkTtlCap(ttl: bigint) {
  if (ttl < LIMITS.minProposalTtl || ttl > LIMITS.maxProposalTtl) fail("InvalidTtl");
}

function checkAssetPolicy({ maxAmount, tiers }: AssetPolicy) {
  if (maxAmount <= 0n || tiers.length < 1 || tiers.length > LIMITS.maxTiersPerAsset) fail("InvalidPolicy");
  let previousMin = -1n;
  let previousApprovals = 0;
  tiers.forEach((tier, i) => {
    if (
      (i === 0 && tier.minAmount !== 0n) ||
      tier.minAmount <= previousMin ||
      tier.approvals < 1 ||
      tier.approvals < previousApprovals ||
      tier.minAmount > maxAmount
    ) {
      fail("InvalidPolicy");
    }
    previousMin = tier.minAmount;
    previousApprovals = tier.approvals;
  });
}

function checkBudget({ limit, period }: Budget) {
  if (limit <= 0n || period.type === "Unknown") fail("InvalidBudget");
  if (period.type === "Fixed" && (period.seconds < LIMITS.minFixedPeriod || period.seconds > LIMITS.maxFixedPeriod)) {
    fail("InvalidBudget");
  }
}

function checkPaymentTimelock({ delayFrom, delay }: PaymentTimelock) {
  if (delayFrom <= 0n) fail("InvalidPolicy");
  if (delay <= 0n || delay > LIMITS.maxPaymentDelay) fail("InvalidDelay");
}

/** Rules that must hold after setup and after every governance change, so a treasury can't lock itself out. */
function checkInvariants(s: TreasuryState) {
  if (s.members.length < 1 || s.members.length > LIMITS.maxMembers) fail("InvalidMemberCount");
  const holding = (role: RoleName) => s.members.filter((m) => hasRole(m.roles, role)).length;
  const approvers = holding("Approver");
  if (!holding("Proposer") || !approvers || !holding("Executor")) fail("MissingRequiredRole");

  const { governanceThreshold, governanceDelay, maxProposalTtl } = s.config;
  if (governanceThreshold < 1 || governanceThreshold > approvers) fail("InvalidThreshold");
  if (governanceDelay > LIMITS.maxGovernanceDelay || governanceDelay >= maxProposalTtl) fail("InvalidDelay");
  if (s.assets.length > LIMITS.maxAssets) fail("TooManyAssets");

  let mostApprovals = governanceThreshold;
  for (const token of s.assets) {
    const highestTier = max(s.policies[token].tiers.map((t) => t.approvals));
    if (highestTier > approvers) fail("InvalidThreshold");
    mostApprovals = Math.max(mostApprovals, highestTier);
    const timelock = s.timelocks[token];
    if (timelock && timelock.delay >= maxProposalTtl) fail("InvalidDelay");
  }
  if (s.independentExecutor) {
    const executorOnly = s.members.some((m) => hasRole(m.roles, "Executor") && !hasRole(m.roles, "Approver"));
    if (mostApprovals > (executorOnly ? approvers : approvers - 1)) fail("NoIndependentExecutor");
  }
}

/* ------------------------------------------------------------------ */
/* Treasury                                                            */
/* ------------------------------------------------------------------ */

export class TreasurySimulator {
  /** Events of the last successful write, in the order the contract emits them. */
  events: StellarSafeEvent[] = [];

  /** @param now - ledger time in Unix seconds. */
  constructor(
    public state: TreasuryState,
    private readonly now: () => bigint,
  ) {}

  /** The state as the screens show it. */
  view(tokenInfo: (id: Address) => TokenInfo, ledger: number): TreasuryView {
    const { state } = this;
    return {
      id: state.id,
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
          return { department: Number(department), token, ...this.getBudget(Number(department), token)! };
        })
        .sort((a, b) => a.department - b.department),
      recipients: state.allowlist,
      listsComplete: true,
      proposalCount: state.nextId,
      ledger,
      ledgerTime: this.now(),
    };
  }

  /** The contract's constructor. */
  static deploy(id: Address, init: InitConfig, now: () => bigint): TreasurySimulator {
    const tierCount = init.assetPolicies.reduce((n, a) => n + a.policy.tiers.length, 0);
    if (
      tierCount > LIMITS.maxInitTiers ||
      init.budgets.length > LIMITS.maxInitBudgets ||
      init.allowlist.length > LIMITS.maxInitAllowlist
    ) {
      fail("InitTooLarge");
    }
    checkTtlCap(init.maxProposalTtl);

    const state: TreasuryState = {
      id,
      config: {
        governanceThreshold: init.governanceThreshold,
        governanceDelay: init.governanceDelay,
        maxProposalTtl: init.maxProposalTtl,
        allowlistEnabled: init.allowlistEnabled,
        paused: false,
        version: 0,
      },
      members: [],
      assets: [],
      policies: {},
      timelocks: {},
      budgets: {},
      usage: {},
      epochs: {},
      allowlist: [...new Set(init.allowlist)],
      independentExecutor: false,
      proposals: [],
      nextId: 0n,
      balances: {},
    };
    for (const { address, roles } of init.members) {
      const mask = typeof roles === "number" ? roles : roles.length ? toRoleMask(roles) : 0;
      checkRoles(state, address, mask);
      state.members.push({ address, roles: mask });
    }
    const sim = new TreasurySimulator(state, now);
    for (const { token, policy } of init.assetPolicies) sim.putAssetPolicy(state, token, policy);
    for (const { department, token, budget } of init.budgets) {
      checkBudget(budget);
      state.budgets[budgetKey(department, token)] = budget;
    }
    checkInvariants(state);
    sim.events = [
      {
        type: "treasury_initialized",
        data: {
          config: state.config,
          members: state.members,
          assetPolicies: [...init.assetPolicies],
          budgets: [...init.budgets],
          allowlist: state.allowlist,
        },
      },
    ];
    return sim;
  }

  /**
   * Whether the contract would refuse to carry out a rule change as things stand. It accepts many of
   * those as proposals, and only refuses them at the end, after the approvals and the waiting period.
   */
  static check(view: TreasuryView, action: Exclude<Action, { type: "Payment" }>): ContractErrorName | undefined {
    if (action.type === "Unknown" || action.type === "Upgrade") return undefined;
    const byToken = <T>(pick: (a: TreasuryView["assets"][number]) => T | undefined) =>
      Object.fromEntries(view.assets.flatMap((a) => (pick(a) === undefined ? [] : [[a.token, pick(a) as T]])));
    const state: TreasuryState = {
      id: view.id,
      config: view.config,
      members: [...view.members],
      assets: view.assets.map((a) => a.token),
      policies: byToken((a) => a.policy),
      timelocks: byToken((a) => a.timelock),
      budgets: Object.fromEntries(view.budgets.map((b) => [budgetKey(b.department, b.token), b])),
      usage: {},
      epochs: {},
      allowlist: [...view.recipients],
      independentExecutor: view.independentExecutor,
      proposals: [],
      nextId: 0n,
      balances: {},
    };
    const sim = new TreasurySimulator(structuredClone(state), () => view.ledgerTime);
    const error = sim.attempt(() => {
      sim.prevalidate(sim.state, action);
      sim.applyGovernance(sim.state, action);
      checkInvariants(sim.state);
    });
    // A budget we don't know of may still exist.
    if (error === "NotConfigured" && action.type === "RemoveBudget" && !view.listsComplete) return undefined;
    return error ?? undefined;
  }

  /* ---- writes ---- */

  propose(proposer: Address, action: KnownAction, ttl: bigint, metadataHash?: string): bigint {
    return this.write((s, emit) => {
      this.requireRole(s, proposer, "Proposer");
      if (ttl <= 0n || ttl > s.config.maxProposalTtl) fail("InvalidTtl");
      const delay = this.delayOf(s, action);
      if (delay !== undefined && ttl <= delay) fail("InvalidTtl");
      this.prevalidate(s, action);

      const id = s.nextId;
      const now = this.now();
      s.proposals.push({
        id,
        proposer,
        action,
        metadataHash,
        createdAt: now,
        expiresAt: now + ttl,
        configVersion: s.config.version,
        approvals: [],
        readyAt: undefined,
        readyEpoch: 0,
        status: "Pending",
        closedAt: undefined,
      });
      s.nextId += 1n;
      emit({
        type: "proposal_created",
        data: {
          proposalId: id,
          proposer,
          action,
          expiresAt: now + ttl,
          configVersion: s.config.version,
          metadataHash,
        },
      });
      return id;
    });
  }

  /** Returns how many approvals now count. */
  approve(approver: Address, id: bigint): number {
    return this.write((s, emit) => {
      this.requireRole(s, approver, "Approver");
      const p = this.openProposal(s, id);
      const epoch = this.epochOf(s, p.action);
      if (p.approvals.some((a) => a.approver === approver && a.epoch === epoch)) fail("AlreadyApproved");

      const before = this.countApprovals(s, p, epoch);
      const approvals = [...p.approvals.filter((a) => a.approver !== approver), { approver, epoch }];
      const next = { ...p, approvals };
      const count = this.countApprovals(s, next, epoch);

      const delay = this.delayOf(s, p.action);
      const required = this.requiredNow(s, p.action);
      let readyAt: bigint | undefined;
      if (delay !== undefined && required !== undefined) {
        const running = p.readyAt !== undefined && p.readyEpoch === epoch;
        if (count >= required && (before < required || !running)) {
          readyAt = this.now() + delay;
          if (readyAt >= p.expiresAt) fail("TimelockOutlivesProposal");
        }
      }
      this.replace(s, readyAt === undefined ? next : { ...next, readyAt, readyEpoch: epoch });
      emit({ type: "proposal_approved", data: { proposalId: id, approver, approvals: count } });
      if (readyAt !== undefined) emit({ type: "proposal_ready", data: { proposalId: id, readyAt } });
      return count;
    });
  }

  revokeApproval(approver: Address, id: bigint): void {
    this.write((s, emit) => {
      const p = this.openProposal(s, id);
      if (!p.approvals.some((a) => a.approver === approver)) fail("NotApproved");
      const next = { ...p, approvals: p.approvals.filter((a) => a.approver !== approver) };
      const required = this.requiredNow(s, p.action);
      const met = required !== undefined && this.countApprovals(s, next, this.epochOf(s, p.action)) >= required;
      this.replace(s, met ? next : { ...next, readyAt: undefined });
      emit({ type: "approval_revoked", data: { proposalId: id, approver } });
    });
  }

  cancel(caller: Address, id: bigint): void {
    this.write((s, emit) => {
      const p = this.proposalIn(s, id);
      if (p.status !== "Pending") fail("ProposalNotPending");
      if (caller !== p.proposer) {
        const { action } = p;
        const targetsGuardian =
          (action.type === "RemoveMember" || action.type === "UpdateMember") &&
          this.holds(s, action.member, "Guardian");
        if (!this.holds(s, caller, "Guardian") || targetsGuardian) fail("Unauthorized");
      }
      this.replace(s, { ...p, status: "Cancelled", closedAt: this.now() });
      emit({ type: "proposal_cancelled", data: { proposalId: id, by: caller } });
    });
  }

  execute(executor: Address, id: bigint): void {
    this.write((s, emit) => {
      this.requireRole(s, executor, "Executor");
      const p = this.openProposal(s, id);
      const epoch = this.epochOf(s, p.action);
      const approvals = this.countApprovals(s, p, epoch);
      if (s.independentExecutor && this.countingApprovers(s, p, epoch).includes(executor)) fail("ExecutorApproved");

      const executed: Proposal = { ...p, status: "Executed", closedAt: this.now() };
      const { action } = p;
      if (action.type === "Payment") {
        const plan = this.paymentPlan(s, action);
        if (approvals < plan.required) fail("InsufficientApprovals");
        if (this.delayOf(s, action) !== undefined) this.checkTimelock(p, epoch);
        this.replace(s, executed);
        const { token, to, amount, department } = action;
        s.usage[budgetKey(department, token)] = { window: plan.window, spent: plan.windowSpent };
        const balance = s.balances[token] ?? 0n;
        if (balance < amount) throw new ContractError(TOKEN_BALANCE_TOO_LOW);
        s.balances[token] = balance - amount;
        emit({
          type: "payment_executed",
          data: { proposalId: id, token, to, amount, department, window: plan.window, windowSpent: plan.windowSpent },
        });
      } else {
        if (approvals < s.config.governanceThreshold) fail("InsufficientApprovals");
        this.checkTimelock(p, epoch);
        this.replace(s, executed);
        this.applyGovernance(s, action);
        s.config = { ...s.config, version: s.config.version + 1 };
        checkInvariants(s);
        emit({ type: "config_updated", data: { proposalId: id, version: s.config.version, action } });
      }
      emit({ type: "proposal_executed", data: { proposalId: id, executor } });
    });
  }

  pause(guardian: Address): void {
    this.write((s, emit) => {
      this.requireRole(s, guardian, "Guardian");
      s.config = { ...s.config, paused: true };
      emit({ type: "paused", data: { by: guardian } });
    });
  }

  deposit(from: Address, token: Address, amount: bigint): void {
    this.write((s, emit) => {
      if (amount <= 0n) fail("InvalidAmount");
      s.balances[token] = (s.balances[token] ?? 0n) + amount;
      emit({ type: "deposited", data: { token, from, amount } });
    });
  }

  /* ---- views ---- */

  getProposal(id: bigint): Proposal {
    return this.proposalIn(this.state, id);
  }

  getBudget(department: number, token: Address): BudgetStatus | undefined {
    const key = budgetKey(department, token);
    const budget = this.state.budgets[key];
    if (!budget) return undefined;
    const window = budgetWindow(budget.period, this.now()).id;
    const usage = this.state.usage[key];
    const spent = usage?.window === window ? usage.spent : 0n;
    const remaining = budget.limit > spent ? budget.limit - spent : 0n;
    return { ...budget, window, spent, remaining };
  }

  getProposalState(id: bigint): ProposalState {
    const s = this.state;
    const p = this.proposalIn(s, id);
    const epoch = this.epochOf(s, p.action);
    const approvals = this.countApprovals(s, p, epoch);
    const readyAt = p.readyEpoch === epoch ? p.readyAt : undefined;
    const status = p.status === "Pending" && this.now() >= p.expiresAt ? "Expired" : p.status;

    let required = 0;
    let blocked: ContractErrorName | undefined;
    if (status === "Pending") {
      const { action } = p;
      if (action.type === "Payment") {
        const plan = this.attempt(() => this.paymentPlan(s, action));
        if (typeof plan === "string") blocked = plan;
        else required = plan.required;
      } else {
        required = s.config.governanceThreshold;
      }
      const delay = this.delayOf(s, action);
      if (!blocked && approvals < required) {
        const tooLate = delay !== undefined && this.now() + delay >= p.expiresAt;
        blocked = tooLate ? "TimelockOutlivesProposal" : "InsufficientApprovals";
      }
      if (!blocked && delay !== undefined) {
        const result = this.attempt(() => this.checkTimelock(p, epoch));
        if (typeof result === "string") blocked = result;
      }
    } else {
      blocked = status === "Expired" ? "ProposalExpired" : "ProposalNotPending";
    }
    return {
      status,
      approvals,
      required,
      readyAt,
      blockedBy: blocked && {
        code: ContractErrorCode[blocked],
        name: blocked,
        message: describeContractError(blocked),
      },
    };
  }

  /* ---- internals ---- */

  /** Run a write on a copy, so a failed call changes nothing, like a reverted transaction. */
  private write<T>(run: (state: TreasuryState, emit: (event: StellarSafeEvent) => void) => T): T {
    const next = structuredClone(this.state);
    const events: StellarSafeEvent[] = [];
    const result = run(next, (event) => events.push(event));
    this.state = next;
    this.events = events;
    return result;
  }

  /** Name of the contract error `run` fails with, or its result. */
  private attempt<T>(run: () => T): T | ContractErrorName {
    try {
      return run();
    } catch (error) {
      if (error instanceof ContractError && error.contractErrorName) return error.contractErrorName;
      throw error;
    }
  }

  private holds(s: TreasuryState, address: Address, role: RoleName): boolean {
    return s.members.some((m) => m.address === address && hasRole(m.roles, role));
  }

  private requireRole(s: TreasuryState, address: Address, role: RoleName) {
    if (!this.holds(s, address, role)) fail("Unauthorized");
  }

  private proposalIn(s: TreasuryState, id: bigint): Proposal {
    return s.proposals.find((p) => p.id === id) ?? fail("ProposalNotFound");
  }

  private openProposal(s: TreasuryState, id: bigint): Proposal {
    const p = this.proposalIn(s, id);
    if (p.status !== "Pending") fail("ProposalNotPending");
    if (this.now() >= p.expiresAt) fail("ProposalExpired");
    return p;
  }

  private replace(s: TreasuryState, proposal: Proposal) {
    s.proposals = s.proposals.map((p) => (p.id === proposal.id ? proposal : p));
  }

  /** Epoch an approval must carry to count: the token's for payments, the config version for everything else. */
  private epochOf(s: TreasuryState, action: Action): number {
    return action.type === "Payment" ? (s.epochs[action.token] ?? 0) : s.config.version;
  }

  private delayOf(s: TreasuryState, action: Action): bigint | undefined {
    return actionDelay(action, s.config, action.type === "Payment" ? s.timelocks[action.token] : undefined);
  }

  private requiredNow(s: TreasuryState, action: Action): number | undefined {
    if (action.type !== "Payment") return s.config.governanceThreshold;
    const policy = s.policies[action.token];
    return policy && requiredApprovals(policy, action.amount);
  }

  private countingApprovers(s: TreasuryState, p: Proposal, epoch: number): Address[] {
    return p.approvals.filter((a) => a.epoch === epoch && this.holds(s, a.approver, "Approver")).map((a) => a.approver);
  }

  private countApprovals(s: TreasuryState, p: Proposal, epoch: number): number {
    return this.countingApprovers(s, p, epoch).length;
  }

  private checkTimelock(p: Proposal, epoch: number) {
    if (p.readyAt === undefined || p.readyEpoch !== epoch) fail("InsufficientApprovals");
    if (this.now() < p.readyAt) fail("TimelockActive");
  }

  private validatePayment(s: TreasuryState, payment: Payment): { policy: AssetPolicy; budget: Budget } {
    if (payment.amount <= 0n) fail("InvalidAmount");
    if (payment.to === s.id) fail("InvalidRecipient");
    const policy = s.policies[payment.token] ?? fail("AssetNotAllowed");
    if (payment.amount > policy.maxAmount) fail("AmountExceedsCap");
    if (s.config.allowlistEnabled && !s.allowlist.includes(payment.to)) fail("RecipientNotAllowed");
    const budget = s.budgets[budgetKey(payment.department, payment.token)] ?? fail("BudgetNotFound");
    if (payment.amount > budget.limit) fail("BudgetExceeded");
    return { policy, budget };
  }

  private paymentPlan(s: TreasuryState, payment: Payment) {
    if (s.config.paused) fail("Paused");
    const { policy, budget } = this.validatePayment(s, payment);
    const window = budgetWindow(budget.period, this.now()).id;
    const usage = s.usage[budgetKey(payment.department, payment.token)];
    const windowSpent = (usage?.window === window ? usage.spent : 0n) + payment.amount;
    if (windowSpent > budget.limit) fail("BudgetExceeded");
    return { required: requiredApprovals(policy, payment.amount), window, windowSpent };
  }

  /** Checks at proposal time. Everything is checked again when the proposal is executed. */
  private prevalidate(s: TreasuryState, action: KnownAction) {
    switch (action.type) {
      case "Payment":
        this.validatePayment(s, action);
        break;
      case "AddMember":
      case "UpdateMember":
        checkRoles(s, action.member, action.roles);
        break;
      case "SetGovernanceThreshold":
        if (action.threshold === 0) fail("InvalidThreshold");
        break;
      case "SetMaxProposalTtl":
        checkTtlCap(action.seconds);
        break;
      case "SetGovernanceDelay":
        if (action.seconds > LIMITS.maxGovernanceDelay) fail("InvalidDelay");
        break;
      case "SetAssetPolicy":
        checkAssetPolicy(action.policy);
        break;
      case "SetBudget":
        checkBudget(action.budget);
        break;
      case "SetPaymentTimelock":
        checkPaymentTimelock(action.timelock);
        break;
    }
  }

  private putAssetPolicy(s: TreasuryState, token: Address, policy: AssetPolicy) {
    checkAssetPolicy(policy);
    if (!s.assets.includes(token)) {
      if (s.assets.length >= LIMITS.maxAssets) fail("TooManyAssets");
      s.assets.push(token);
    }
    s.policies[token] = policy;
  }

  private applyGovernance(s: TreasuryState, action: Exclude<Action, { type: "Payment" }>) {
    /** Changing a token's rules resets approvals on pending payments in that token. */
    const resetApprovals = (token: Address) => (s.epochs[token] = (s.epochs[token] ?? 0) + 1);
    const memberIndex = (address: Address) => s.members.findIndex((m) => m.address === address);

    switch (action.type) {
      case "AddMember":
        checkRoles(s, action.member, action.roles);
        if (memberIndex(action.member) >= 0) fail("MemberExists");
        s.members.push({ address: action.member, roles: action.roles });
        break;
      case "UpdateMember": {
        checkRoles(s, action.member, action.roles);
        const i = memberIndex(action.member);
        if (i < 0) fail("MemberNotFound");
        s.members[i] = { address: action.member, roles: action.roles };
        break;
      }
      case "RemoveMember": {
        const i = memberIndex(action.member);
        if (i < 0) fail("MemberNotFound");
        s.members.splice(i, 1);
        break;
      }
      case "SetGovernanceThreshold":
        s.config = { ...s.config, governanceThreshold: action.threshold };
        break;
      case "SetMaxProposalTtl":
        checkTtlCap(action.seconds);
        s.config = { ...s.config, maxProposalTtl: action.seconds };
        break;
      case "SetGovernanceDelay":
        s.config = { ...s.config, governanceDelay: action.seconds };
        break;
      case "SetAssetPolicy":
        this.putAssetPolicy(s, action.token, action.policy);
        resetApprovals(action.token);
        break;
      case "RemoveAssetPolicy":
        if (!s.assets.includes(action.token)) fail("NotConfigured");
        s.assets = s.assets.filter((t) => t !== action.token);
        delete s.policies[action.token];
        resetApprovals(action.token);
        break;
      case "SetBudget":
        checkBudget(action.budget);
        s.budgets[budgetKey(action.department, action.token)] = action.budget;
        resetApprovals(action.token);
        break;
      case "RemoveBudget": {
        const key = budgetKey(action.department, action.token);
        if (!isDefined(s.budgets[key])) fail("NotConfigured");
        // What was spent is kept, so removing and adding a budget can't reset it.
        delete s.budgets[key];
        resetApprovals(action.token);
        break;
      }
      case "SetAllowlistEnabled":
        s.config = { ...s.config, allowlistEnabled: action.enabled };
        break;
      case "SetRecipientAllowed":
        s.allowlist = s.allowlist.filter((a) => a !== action.recipient);
        if (action.allowed) s.allowlist.push(action.recipient);
        break;
      case "Unpause":
        s.config = { ...s.config, paused: false };
        break;
      case "SetIndependentExecutor":
        s.independentExecutor = action.enabled;
        break;
      case "SetPaymentTimelock":
        checkPaymentTimelock(action.timelock);
        s.timelocks[action.token] = action.timelock;
        resetApprovals(action.token);
        break;
      case "RemovePaymentTimelock":
        if (!isDefined(s.timelocks[action.token])) fail("NotConfigured");
        delete s.timelocks[action.token];
        resetApprovals(action.token);
        break;
      case "Upgrade":
        // On chain this fails too, unless someone uploaded that code first.
        throw new Error("This contract code has not been uploaded, so the treasury cannot switch to it.");
      case "Unknown":
        throw new Error(`Unknown action "${action.name}".`);
    }
  }
}
