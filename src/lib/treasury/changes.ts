import {
  type Action,
  type ContractErrorName,
  type KnownAction,
  type Member,
  describeContractError,
  hasRole,
} from "@stellarsafe/sdk";
import type { ProposalView, TreasuryView } from "@/lib/contract/gateway";
import { TreasurySimulator } from "@/lib/contract/simulator";
import { type Context, actionChanges, plural } from "./describe";

/** An action that changes the treasury's rules. */
export type Change = Exclude<KnownAction, { type: "Payment" }>;

export const approverCount = (members: readonly Member[]) => members.filter((m) => hasRole(m.roles, "Approver")).length;

/** The approvers left once a change is applied. */
function approversAfter(view: TreasuryView, action: Action): number {
  switch (action.type) {
    case "RemoveMember":
      return approverCount(view.members.filter((m) => m.address !== action.member));
    case "UpdateMember":
      return approverCount(view.members.map((m) => (m.address === action.member ? { ...m, roles: action.roles } : m)));
    default:
      return approverCount(view.members);
  }
}

/** Why the contract refuses these rules, in plain words. */
export function ruleProblem(error: ContractErrorName, approvers: number): string {
  switch (error) {
    case "MissingRequiredRole":
      return "A treasury always needs at least one proposer, one approver and one executor.";
    case "InvalidThreshold":
      return `There would be ${plural(approvers, "approver")}, but some proposals would need more approvals than that.`;
    case "NoIndependentExecutor":
      return "Someone who didn't approve has to carry out each proposal, and with these members that isn't always possible.";
    case "InvalidPolicy":
      return "Each level must start at a higher amount than the one before, need at least as many approvals, and stay within the largest payment.";
    case "InvalidTtl":
      return "Proposals can stay open for 1 hour to 90 days.";
    case "InvalidDelay":
      return "A waiting period can be at most 30 days, and must be shorter than the time a proposal stays open.";
    case "InvalidBudget":
      return "The budget must be more than 0.";
    default:
      return describeContractError(error);
  }
}

/** Why the contract would refuse to carry out a change as things stand. Undefined if it wouldn't. */
export function changeProblem(view: TreasuryView, action: Exclude<Action, { type: "Payment" }>): string | undefined {
  const error = TreasurySimulator.check(view, action);
  return error && ruleProblem(error, approversAfter(view, action));
}

/** Whether a change would leave everything as it is. */
export function isUnchanged(context: Context, action: Change): boolean {
  if (action.type === "SetRecipientAllowed") {
    const allowed = context.view.recipients.includes(action.recipient);
    return allowed === action.allowed && (allowed || context.view.listsComplete);
  }
  const changes = actionChanges(action, context);
  return changes.length > 0 && changes.every((c) => c.before !== undefined && c.before === c.after);
}

/** Changing these also restarts approvals of payments in the same token. */
const TOKEN_RULES = new Set<Action["type"]>([
  "SetAssetPolicy",
  "RemoveAssetPolicy",
  "SetBudget",
  "RemoveBudget",
  "SetPaymentTimelock",
  "RemovePaymentTimelock",
]);

/** Open proposals whose approvals stop counting once a change is applied. */
export function losesApprovals<T extends ProposalView>(action: Change, open: T[]): T[] {
  return open.filter(({ proposal: { action: other }, state }) => {
    if (state.status !== "Pending" || state.approvals === 0) return false;
    if (other.type !== "Payment") return true;
    return TOKEN_RULES.has(action.type) && "token" in action && action.token === other.token;
  });
}
