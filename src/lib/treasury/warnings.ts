import { hasRole } from "@stellarsafe/sdk";
import type { TreasuryView } from "@/lib/contract/gateway";
import { approverCount } from "./changes";
import { list, money, plural } from "./describe";
import type { Names } from "./labels";

/** Rules the contract accepts, but that can leave a treasury stuck or without a brake. */
export function memberWarnings(view: TreasuryView): string[] {
  const approvers = approverCount(view.members);
  const most = Math.max(
    view.config.governanceThreshold,
    ...view.assets.flatMap((a) => a.policy.tiers.map((t) => t.approvals)),
  );
  const warnings = [];
  if (approvers <= most) {
    warnings.push(
      `Some proposals need ${plural(most, "approval")}, and there ${approvers === 1 ? "is" : "are"} ${plural(approvers, "approver")}. ` +
        "If one is away or loses their key, those proposals get stuck. A spare approver prevents that.",
    );
  }
  if (!view.members.some((m) => hasRole(m.roles, "Guardian"))) {
    warnings.push("There is no guardian, so nobody can stop a wrong proposal or pause payments in an emergency.");
  }
  return warnings;
}

/** What one person could do without anyone else. The contract lets members approve their own proposals. */
export function soloWarnings(view: TreasuryView, names: Names): string[] {
  if (view.independentExecutor) return [];
  const powers = view.assets
    .filter((a) => a.policy.tiers[0].approvals === 1)
    .map(({ token, policy }) => {
      const next = policy.tiers.find((t) => t.approvals > 1);
      return next
        ? `make payments below ${money(view, token, next.minAmount)}`
        : `make payments of up to ${money(view, token, policy.maxAmount)}`;
    });
  if (view.config.governanceThreshold === 1) powers.push("change any rule");
  if (powers.length === 0) return [];
  return view.members
    .filter((m) => hasRole(m.roles, "Proposer") && hasRole(m.roles, "Approver") && hasRole(m.roles, "Executor"))
    .map((m) => `${names.address(m.address)} can ${list(powers)} alone, without anyone else agreeing.`);
}
