import { canApprove, canCancel, checkExecution, countedApprovers, hasRole } from "@stellarsafe/sdk";
import type { ProposalView, TreasuryView } from "@/lib/contract/gateway";
import { list } from "./describe";
import type { Names } from "./labels";
import type { ProposalStatus } from "./status";

type Item = ProposalView & { status: ProposalStatus };

export interface Permissions {
  approve: boolean;
  /** Take back an approval given earlier. */
  revoke: boolean;
  execute: boolean;
  /** Withdraw your own proposal. */
  withdraw: boolean;
  /** Stop someone else's proposal, as a guardian. */
  veto: boolean;
}

/**
 * What an address can do with a proposal now. This only decides which buttons to show: every
 * action is tried on the contract before signing, and the contract has the last word.
 */
export function permissions(item: Item, view: TreasuryView, address: string | null | undefined): Permissions {
  const { proposal, state, status } = item;
  if (!address || !status.open) {
    return { approve: false, revoke: false, execute: false, withdraw: false, veto: false };
  }
  const mine = proposal.proposer === address;
  const cancel = canCancel(proposal, view.members, address);
  // Never ask someone to agree to something this app can't explain.
  const understood = proposal.action.type !== "Unknown";
  const executionState = status.stage === "ready" ? { ...state, blockedBy: undefined } : state;
  return {
    approve: understood && canApprove(proposal, state, view.members, address),
    revoke: proposal.approvals.some((a) => a.approver === address),
    execute: understood && !checkExecution(proposal, address, { ...view, state: executionState }),
    withdraw: mine && cancel,
    veto: !mine && cancel,
  };
}

/** Whether a proposal is waiting for this person. */
export function needsYou(item: Item, view: TreasuryView, address: string | null | undefined): boolean {
  const can = permissions(item, view, address);
  return (item.status.stage === "approving" && can.approve) || (item.status.stage === "ready" && can.execute);
}

/** Members whose approval counts, whose no longer does, and who could still approve. */
export function approvers({ proposal, state }: ProposalView, view: TreasuryView) {
  const counted = countedApprovers(proposal, state, view.members);
  return {
    counted,
    lost: proposal.approvals.map((a) => a.approver).filter((a) => !counted.includes(a)),
    remaining: view.members
      .filter((m) => hasRole(m.roles, "Approver") && !counted.includes(m.address))
      .map((m) => m.address),
  };
}

/** Who can carry a proposal out, as "Ada or Dev". */
export function executorsText(item: ProposalView, view: TreasuryView, names: Names): string {
  const { counted } = approvers(item, view);
  const able = view.members.filter(
    (m) => hasRole(m.roles, "Executor") && !(view.independentExecutor && counted.includes(m.address)),
  );
  return able.length ? list(able.map((m) => names.address(m.address))).replace(/ and ([^,]*)$/, " or $1") : "nobody";
}
