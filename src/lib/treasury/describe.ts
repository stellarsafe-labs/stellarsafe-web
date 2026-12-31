import {
  type Action,
  type Address,
  type AssetPolicy,
  type Period,
  type RoleName,
  actionDelay,
  requiredApprovals,
  roleNames,
} from "@stellarsafe/sdk";
import type { TreasuryView } from "@/lib/contract/gateway";
import { formatAmount } from "@/lib/domain/amount";
import { shortAddress } from "@/lib/stellar/address";
import type { Names } from "./labels";

/** What an action means, in words. Everything here comes from the chain, never from what a proposer wrote. */

export interface Context {
  view: TreasuryView;
  names: Names;
}

export const plural = (n: number | bigint, word: string) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;

/** "a", "a and b", "a, b and c". */
export function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "3 days", "36 hours", "10 minutes". Exact: it never rounds. */
export function duration(seconds: bigint): string {
  for (const [size, word] of [
    [86_400n, "day"],
    [3600n, "hour"],
    [60n, "minute"],
  ] as const) {
    if (seconds >= size && seconds % size === 0n) return plural(seconds / size, word);
  }
  return plural(seconds, "second");
}

/** A token's symbol and decimals, if they could be read. */
export const tokenDetails = (view: TreasuryView, token: Address) =>
  (view.assets.find((a) => a.token === token)?.info ?? view.otherTokens.find((t) => t.id === token))?.details;

export function tokenSymbol(view: TreasuryView, token: Address): string {
  return tokenDetails(view, token)?.symbol ?? shortAddress(token);
}

/** An exact amount with its token. If the token's decimals are unknown it says so rather than guess. */
export function money(view: TreasuryView, token: Address, amount: bigint): string {
  const details = tokenDetails(view, token);
  if (!details) return `${amount} units of ${shortAddress(token)}`;
  const { decimals, symbol } = details;
  return `${formatAmount(amount, { decimals, maxFraction: decimals })} ${symbol}`;
}

export function per(period: Period): string {
  switch (period.type) {
    case "CalendarMonth":
      return "per month";
    case "CalendarQuarter":
      return "per quarter";
    case "Fixed":
      return `every ${duration(period.seconds)}`;
    case "Unknown":
      return `per unknown period (${period.name})`;
  }
}

export const ROLE_TEXT: Record<RoleName, { label: string; can: string }> = {
  Proposer: { label: "Proposer", can: "Suggests payments and rule changes." },
  Approver: { label: "Approver", can: "Agrees to proposals. Their approvals count toward the number needed." },
  Executor: { label: "Executor", can: "Carries out proposals once they are approved." },
  Guardian: { label: "Guardian", can: "Can stop any proposal and pause all payments." },
};

export const rolesText = (mask: number) => list(roleNames(mask).map((r) => ROLE_TEXT[r].label.toLowerCase()));

/** What to call the payments between one approval level and the next. */
function amountRange(view: TreasuryView, token: Address, from: bigint, to: bigint | undefined): string {
  if (to === undefined) return from === 0n ? "Any amount" : `${money(view, token, from)} or more`;
  const below = money(view, token, to);
  return from === 0n ? `Below ${below}` : `${money(view, token, from)} to just below ${below}`;
}

/** One line per approval level, smallest payments first. */
export function tierLines(view: TreasuryView, token: Address, policy: AssetPolicy): [string, string][] {
  return policy.tiers.map(({ minAmount, approvals }, i) => [
    amountRange(view, token, minAmount, policy.tiers[i + 1]?.minAmount),
    plural(approvals, "approval"),
  ]);
}

/** Two policies side by side: every amount range that has its own level in either of them. */
function compareTiers(view: TreasuryView, token: Address, now: AssetPolicy | undefined, next: AssetPolicy): Change[] {
  const starts = [...new Set([...(now?.tiers ?? []), ...next.tiers].map((t) => t.minAmount))].sort((a, b) =>
    a < b ? -1 : 1,
  );
  return starts.map((from, i) => ({
    label: amountRange(view, token, from, starts[i + 1]),
    before: now && plural(requiredApprovals(now, from), "approval"),
    after: plural(requiredApprovals(next, from), "approval"),
  }));
}

/** Approvals an action needs under the current rules. Undefined if its token can't be spent. */
export function approvalsNeeded(view: TreasuryView, action: Action): number | undefined {
  if (action.type !== "Payment") return view.config.governanceThreshold;
  const policy = view.assets.find((a) => a.token === action.token)?.policy;
  return policy && requiredApprovals(policy, action.amount);
}

/** Seconds an action must wait after its last approval. Undefined if it need not wait. */
export function waitingPeriod(view: TreasuryView, action: Action): bigint | undefined {
  const timelock = action.type === "Payment" ? view.assets.find((a) => a.token === action.token)?.timelock : undefined;
  return actionDelay(action, view.config, timelock) || undefined;
}

/** What the proposal does, as a short sentence without a full stop. */
export function actionTitle(action: Action, { view, names }: Context): string {
  switch (action.type) {
    case "Payment":
      return `Pay ${money(view, action.token, action.amount)} to ${names.address(action.to)}`;
    case "AddMember":
      return `Add ${names.address(action.member)} as ${rolesText(action.roles)}`;
    case "UpdateMember":
      return `Change ${names.address(action.member)}'s roles to ${rolesText(action.roles)}`;
    case "RemoveMember":
      return `Remove ${names.address(action.member)}`;
    case "SetGovernanceThreshold":
      return `Require ${plural(action.threshold, "approval")} for rule changes`;
    case "SetGovernanceDelay":
      return action.seconds === 0n
        ? "Make rule changes without a waiting period"
        : `Wait ${duration(action.seconds)} before rule changes`;
    case "SetMaxProposalTtl":
      return `Let proposals stay open for up to ${duration(action.seconds)}`;
    case "SetAssetPolicy":
      return `Change the payment rules for ${tokenSymbol(view, action.token)}`;
    case "RemoveAssetPolicy":
      return `Stop payments in ${tokenSymbol(view, action.token)}`;
    case "SetBudget":
      return `Set the ${names.department(action.department)} budget to ${money(view, action.token, action.budget.limit)} ${per(action.budget.period)}`;
    case "RemoveBudget":
      return `Remove the ${names.department(action.department)} budget in ${tokenSymbol(view, action.token)}`;
    case "SetAllowlistEnabled":
      return action.enabled ? "Only allow payments to approved recipients" : "Allow payments to any address";
    case "SetRecipientAllowed":
      return `${action.allowed ? "Allow" : "Stop"} payments to ${names.address(action.recipient)}`;
    case "SetIndependentExecutor":
      return action.enabled
        ? "Require someone who didn't approve to carry out a proposal"
        : "Let approvers carry out proposals they approved";
    case "SetPaymentTimelock":
      return `Wait ${duration(action.timelock.delay)} before paying ${money(view, action.token, action.timelock.delayFrom)} or more`;
    case "RemovePaymentTimelock":
      return `Pay large ${tokenSymbol(view, action.token)} amounts without a waiting period`;
    case "Unpause":
      return "Resume payments";
    case "Upgrade":
      return "Replace the treasury's contract code";
    case "Unknown":
      return `Unknown change (${action.name})`;
  }
}

export interface Change {
  label: string;
  before?: string;
  after: string;
}

/** Exactly what would change, next to how it is now. */
export function actionChanges(action: Action, { view, names }: Context): Change[] {
  const { config } = view;
  const asset = "token" in action ? view.assets.find((a) => a.token === action.token) : undefined;
  const rolesNow = (address: Address) => {
    const member = view.members.find((m) => m.address === address);
    return member ? rolesText(member.roles) : "not a member";
  };
  switch (action.type) {
    case "Payment":
      return [
        { label: "Amount", after: money(view, action.token, action.amount) },
        { label: "To", after: names.address(action.to) },
        { label: "Budget", after: names.department(action.department) },
      ];
    case "AddMember":
    case "UpdateMember":
      return [{ label: "Roles", before: rolesNow(action.member), after: rolesText(action.roles) }];
    case "RemoveMember":
      return [{ label: "Roles", before: rolesNow(action.member), after: "not a member" }];
    case "SetGovernanceThreshold":
      return [
        {
          label: "Approvals for rule changes",
          before: String(config.governanceThreshold),
          after: String(action.threshold),
        },
      ];
    case "SetGovernanceDelay":
      return [
        {
          label: "Waiting period for rule changes",
          before: duration(config.governanceDelay),
          after: duration(action.seconds),
        },
      ];
    case "SetMaxProposalTtl":
      return [
        {
          label: "Longest a proposal can stay open",
          before: duration(config.maxProposalTtl),
          after: duration(action.seconds),
        },
      ];
    case "SetAssetPolicy":
      return [
        {
          label: "Largest payment",
          before: asset && money(view, action.token, asset.policy.maxAmount),
          after: money(view, action.token, action.policy.maxAmount),
        },
        ...compareTiers(view, action.token, asset?.policy, action.policy),
      ];
    case "RemoveAssetPolicy":
      return [{ label: `Payments in ${tokenSymbol(view, action.token)}`, before: "allowed", after: "not allowed" }];
    case "SetBudget":
    case "RemoveBudget": {
      const now = view.budgets.find((b) => b.department === action.department && b.token === action.token);
      const text = (b: { limit: bigint; period: Period }) => `${money(view, action.token, b.limit)} ${per(b.period)}`;
      return [
        {
          label: `${names.department(action.department)} budget`,
          before: now ? text(now) : view.listsComplete ? "none" : undefined,
          after: action.type === "SetBudget" ? text(action.budget) : "none",
        },
      ];
    }
    case "SetAllowlistEnabled":
      return [
        {
          label: "Payments can go to",
          before: config.allowlistEnabled ? "approved recipients only" : "any address",
          after: action.enabled ? "approved recipients only" : "any address",
        },
      ];
    case "SetRecipientAllowed":
      return [{ label: names.address(action.recipient), after: action.allowed ? "can be paid" : "can't be paid" }];
    case "SetIndependentExecutor":
      return [
        {
          label: "Approvers can carry out what they approved",
          before: view.independentExecutor ? "no" : "yes",
          after: action.enabled ? "no" : "yes",
        },
      ];
    case "SetPaymentTimelock":
    case "RemovePaymentTimelock": {
      const text = (t: { delay: bigint; delayFrom: bigint }) =>
        `${duration(t.delay)}, from ${money(view, action.token, t.delayFrom)}`;
      return [
        {
          label: "Waiting period for large payments",
          before: asset?.timelock ? text(asset.timelock) : "none",
          after: action.type === "SetPaymentTimelock" ? text(action.timelock) : "none",
        },
      ];
    }
    case "Unpause":
      return [{ label: "Payments", before: config.paused ? "paused" : "running", after: "running" }];
    case "Upgrade":
      return [{ label: "New contract code (SHA-256)", after: action.wasmHash }];
    case "Unknown":
      return [];
  }
}

/** The address an action is about, so it can be shown in full. */
export function actionAddress(action: Action): Address | undefined {
  switch (action.type) {
    case "Payment":
      return action.to;
    case "AddMember":
    case "UpdateMember":
    case "RemoveMember":
      return action.member;
    case "SetRecipientAllowed":
      return action.recipient;
    default:
      return undefined;
  }
}
