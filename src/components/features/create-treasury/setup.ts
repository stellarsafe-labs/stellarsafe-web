import { ContractError, type InitConfig, LIMITS } from "@stellarsafe/sdk";
import type { TokenInfo, TreasuryView } from "@/lib/contract/gateway";
import { TreasurySimulator } from "@/lib/contract/simulator";
import { isStellarAddress, shortAddress } from "@/lib/stellar/address";
import { approverCount, ruleProblem } from "@/lib/treasury/changes";
import type { Names } from "@/lib/treasury/labels";
import {
  type DurationText,
  type PolicyText,
  parseCount,
  parseDuration,
  parsePeriod,
  parsePolicy,
  parsePositive,
} from "../change/values";

export const STEPS = ["Members", "Payments", "Budgets", "Recipients", "Rule changes", "Review"] as const;

/** What people fill in, as they typed it. */
export interface Setup {
  name: string;
  description: string;
  members: { address: string; name: string; roles: number }[];
  tokens: { info: TokenInfo; policy: PolicyText }[];
  budgets: { name: string; token: string; limit: string; period: string }[];
  onlyApproved: boolean;
  recipients: { address: string; name: string }[];
  /** For rule changes. */
  approvals: string;
  wait: DurationText;
  openTime: DurationText;
}

export const startSetup = (me: string): Setup => ({
  name: "",
  description: "",
  members: [{ address: me, name: "", roles: 7 }],
  tokens: [],
  budgets: [],
  onlyApproved: true,
  recipients: [],
  approvals: "2",
  wait: { value: "1", unit: "days" },
  openTime: { value: "30", unit: "days" },
});

/** The first rule for a new token: one more approval for larger payments, if there are enough approvers. */
export const startPolicy = (setup: Setup): PolicyText => ({
  max: "",
  base: approverCount(setup.members) > 1 ? "2" : "1",
  levels: [],
});

const symbol = (t: TokenInfo) => t.details?.symbol ?? shortAddress(t.id);

/** What is missing or wrong in a list of people. */
function addressProblem(people: { address: string }[], who: string): string | undefined {
  const seen = new Set<string>();
  for (const [i, { address }] of people.entries()) {
    if (!isStellarAddress(address.trim())) return `${who} ${i + 1} needs a valid Stellar address.`;
    if (seen.has(address.trim())) return `${who} ${i + 1} is already in the list.`;
    seen.add(address.trim());
  }
}

/** What isn't filled in yet on one step. */
function missing(s: Setup, step: number): string | undefined {
  switch (STEPS[step]) {
    case "Members": {
      if (!s.name.trim()) return "Give the treasury a name.";
      const roleless = s.members.findIndex((m) => m.roles === 0);
      return (
        addressProblem(s.members, "Member") ??
        (roleless >= 0 ? `Choose at least one role for member ${roleless + 1}.` : undefined)
      );
    }
    case "Payments": {
      if (s.tokens.length === 0) return "Add at least one token the treasury will pay with.";
      const open = s.tokens.find((t) => !t.info.details || !parsePolicy(t.policy, t.info.details.decimals));
      return open && `Fill in the largest payment and the approvals for ${symbol(open.info)}.`;
    }
    case "Budgets": {
      const i = s.budgets.findIndex((b) => budgetLimit(s, b) === undefined);
      return i >= 0 ? `Fill in the amount of budget ${i + 1}.` : undefined;
    }
    case "Recipients":
      return s.onlyApproved ? addressProblem(s.recipients, "Recipient") : undefined;
    case "Rule changes":
      return parseCount(s.approvals) === undefined || !parseDuration(s.openTime) || parseDuration(s.wait) === undefined
        ? "Fill in every field with a whole number."
        : undefined;
  }
}

function budgetLimit(s: Setup, b: Setup["budgets"][number]) {
  const details = s.tokens.find((t) => t.info.id === b.token)?.info.details;
  return details && parsePositive(b.limit, details.decimals);
}

/** The contract's starting state, with only the steps up to `last` filled in. Those must be complete. */
function initUpTo(s: Setup, last: number): InitConfig {
  const has = (step: (typeof STEPS)[number]) => STEPS.indexOf(step) <= last;
  const rules = has("Rule changes");
  return {
    members: s.members.map((m) => ({ address: m.address.trim(), roles: m.roles })),
    assetPolicies: has("Payments")
      ? s.tokens.map((t) => ({ token: t.info.id, policy: parsePolicy(t.policy, t.info.details!.decimals)! }))
      : [],
    budgets: has("Budgets")
      ? s.budgets.map((b, i) => ({
          department: i + 1,
          token: b.token,
          budget: { limit: budgetLimit(s, b)!, period: parsePeriod(b.period) },
        }))
      : [],
    allowlistEnabled: has("Recipients") && s.onlyApproved,
    allowlist: has("Recipients") && s.onlyApproved ? s.recipients.map((r) => r.address.trim()) : [],
    governanceThreshold: rules ? parseCount(s.approvals)! : 1,
    governanceDelay: rules ? parseDuration(s.wait)! : 0n,
    maxProposalTtl: rules ? parseDuration(s.openTime)! : LIMITS.maxProposalTtl,
  };
}

const now = () => BigInt(Math.floor(Date.now() / 1000));

/**
 * The first step up to `last` that can't stay as it is, and why. After what is missing, it asks the
 * contract's own rules, so the wizard never lets through what the contract would refuse.
 */
export function firstProblem(s: Setup, last: number): { step: number; text: string } | undefined {
  for (let step = 0; step <= Math.min(last, STEPS.length - 2); step++) {
    const text = missing(s, step);
    if (text) return { step, text };
    try {
      TreasurySimulator.deploy("", initUpTo(s, step), now);
    } catch (e) {
      if (!(e instanceof ContractError)) throw e;
      return {
        step,
        text: e.contractErrorName ? ruleProblem(e.contractErrorName, approverCount(s.members)) : e.message,
      };
    }
  }
}

/** Only for a setup without problems. */
export const toInit = (s: Setup): InitConfig => initUpTo(s, STEPS.length - 1);

/** The treasury as it will be, to review it with the same words the app uses later. */
export function preview(s: Setup): TreasuryView {
  const tokens = new Map(s.tokens.map((t) => [t.info.id, t.info]));
  return TreasurySimulator.deploy("", toInit(s), now).view((id) => tokens.get(id) ?? { id }, 0);
}

/** The names just typed, before they are saved. */
export const setupNames = (s: Setup, names: Names): Names => {
  const typed = new Map([...s.members, ...s.recipients].map((p) => [p.address.trim(), p.name.trim()]));
  const known = (address: string) => typed.get(address) || names.known(address);
  return {
    known,
    address: (address) => known(address) ?? shortAddress(address),
    department: (n) => s.budgets[n - 1]?.name.trim() || `Department ${n}`,
  };
};
