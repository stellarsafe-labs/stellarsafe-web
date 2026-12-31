import { ContractError, budgetWindow, describeContractError } from "@stellarsafe/sdk";
import type { ProposalView, TreasuryView } from "@/lib/contract/gateway";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { changeProblem } from "./changes";
import { approvalsNeeded, duration, money, plural } from "./describe";
import type { Names } from "./labels";

export type Stage = "approving" | "waiting" | "ready" | "blocked" | "expired" | "executed" | "cancelled";

export interface ProposalStatus {
  stage: Stage;
  /** Still open, so members can act on it. */
  open: boolean;
  approvals: number;
  /** Undefined if the token can no longer be spent. */
  required: number | undefined;
  /** When the waiting period ends, in milliseconds. */
  readyAt?: number;
  /** Approvals were given, but a rule change since then means some no longer count. */
  approvalsLost: number;
  /** What is stopping it, in plain words. */
  reason?: string;
  /** The contract would refuse this rule change in the end, even with every approval. */
  problem?: string;
}

/** Where a proposal stands. `now` is ledger time in milliseconds. */
export function proposalStatus(
  view: TreasuryView,
  { proposal, state }: ProposalView,
  names: Names,
  now: number,
): ProposalStatus {
  const required = approvalsNeeded(view, proposal.action);
  const expiresAt = Number(proposal.expiresAt) * 1000;
  const base = { approvals: state.approvals, required, approvalsLost: 0 };
  if (state.status === "Executed") return { ...base, stage: "executed", open: false };
  if (state.status === "Cancelled") return { ...base, stage: "cancelled", open: false };
  if (state.status === "Expired" || now >= expiresAt) {
    return { ...base, stage: "expired", open: false, reason: `It was open until ${fmtDateTime(expiresAt)}.` };
  }

  const readyAt = state.readyAt === undefined ? undefined : Number(state.readyAt) * 1000;
  const { action } = proposal;
  const problem = action.type === "Payment" ? undefined : changeProblem(view, action);
  const open = {
    ...base,
    problem,
    open: true,
    readyAt,
    approvalsLost: proposal.approvals.length - state.approvals,
  };
  const blocker = state.blockedBy?.name;
  const ready: ProposalStatus = problem ? { ...open, stage: "blocked", reason: problem } : { ...open, stage: "ready" };
  if (!state.blockedBy) return ready;
  switch (blocker) {
    case "InsufficientApprovals": {
      const missing = (required ?? 0) - state.approvals;
      return { ...open, stage: "approving", reason: `Needs ${plural(Math.max(1, missing), "more approval")}.` };
    }
    case "TimelockActive":
      // The countdown may end between two reads of the chain.
      if (readyAt !== undefined && now >= readyAt) return ready;
      return { ...open, stage: "waiting", reason: `Waiting period until ${fmtDateTime(readyAt!)}.` };
    default:
      return { ...open, stage: "blocked", reason: blockerText(view, proposal, state.blockedBy, names, now) };
  }
}

function blockerText(
  view: TreasuryView,
  { action, expiresAt }: ProposalView["proposal"],
  blocker: NonNullable<ProposalView["state"]["blockedBy"]>,
  names: Names,
  now: number,
): string {
  if (blocker.name === "TimelockOutlivesProposal") {
    const closes = fmtDateTime(Number(expiresAt) * 1000);
    return `There isn't enough time left for the waiting period before it closes on ${closes}. Cancel it and propose it again.`;
  }
  if (action.type !== "Payment") return blocker.message;
  const { token, department, to } = action;
  switch (blocker.name) {
    case "Paused":
      return "Payments are paused. They resume once members approve it.";
    case "BudgetExceeded": {
      const budget = view.budgets.find((b) => b.department === department && b.token === token);
      if (!budget || budget.period.type === "Unknown") return blocker.message;
      if (action.amount > budget.limit) {
        return `It is more than the whole ${names.department(department)} budget of ${money(view, token, budget.limit)}.`;
      }
      const resets = Number(budgetWindow(budget.period, BigInt(Math.floor(now / 1000))).end) * 1000;
      const later =
        resets < Number(expiresAt) * 1000
          ? `The budget starts again on ${fmtDate(resets)}.`
          : `The budget starts again on ${fmtDate(resets)}, after this proposal closes.`;
      return `Only ${money(view, token, budget.remaining)} is left in the ${names.department(department)} budget. ${later}`;
    }
    case "BudgetNotFound":
      return `There is no ${names.department(department)} budget any more.`;
    case "RecipientNotAllowed":
      return `${names.address(to)} is not an approved recipient.`;
    case "AssetNotAllowed":
      return "This treasury no longer makes payments in this token.";
    case "AmountExceedsCap":
      return "It is above the largest payment the rules allow.";
    default:
      return blocker.message;
  }
}

/** Stellar's own token contract fails with this code when a balance is too low. */
const TOKEN_BALANCE_TOO_LOW = 10;

/** An error, in words a member can act on. */
export function errorText(error: unknown): string {
  if (error instanceof ContractError) {
    if (error.contractErrorName) return describeContractError(error.contractErrorName);
    if (error.contractCode === TOKEN_BALANCE_TOO_LOW) return "The treasury doesn't hold enough of this token.";
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** Time left, for a countdown: "2 days", "3 h 20 min", "45 s". */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  if (s < 2 * 86_400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return duration(BigInt(Math.floor(s / 86_400) * 86_400));
}
