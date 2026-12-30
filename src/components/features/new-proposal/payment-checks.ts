import type { ContractErrorName } from "@stellarsafe/sdk";
import { type Payment, checkPayment } from "@stellarsafe/sdk";
import type { PolicyCheck } from "@/components/shared/policy-checks";
import type { TreasuryView } from "@/lib/contract/gateway";
import { money } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";

/** Problems that only stop the payment later. The contract still accepts the proposal. */
const LATER = new Set<ContractErrorName>(["Paused", "BudgetExceeded"]);

/** The contract's checks on a payment, in plain words. `blocked` means it would refuse the proposal. */
export function paymentChecks(
  view: TreasuryView,
  payment: Payment,
  names: Names,
): { checks: PolicyCheck[]; blocked: boolean } {
  const asset = view.assets.find((a) => a.token === payment.token);
  const budget = view.budgets.find((b) => b.token === payment.token && b.department === payment.department);
  const known = view.recipients.includes(payment.to);
  const broken = new Set(
    checkPayment(payment, {
      config: view.config,
      policy: asset?.policy,
      budget,
      // If the lists may be incomplete, let the contract decide when the proposal is tried.
      recipientAllowed: known || !view.listsComplete,
      treasuryId: view.id,
    }).map((v) => v.code),
  );
  // Not filled in yet is not a problem to report: the form asks for it.
  if (!view.listsComplete || payment.department < 0) broken.delete("BudgetNotFound");
  if (!payment.to) broken.delete("RecipientNotAllowed");
  // checkPayment looks at what is left now. More than the whole budget can never be paid.
  const overWholeBudget = budget !== undefined && payment.amount > budget.limit;
  const show = (amount: bigint) => money(view, payment.token, amount);

  const checks: PolicyCheck[] = [];
  const add = (id: string, label: string, failed: boolean, good: string, bad: string, later = false) =>
    checks.push({ id, label, status: !failed ? "pass" : later ? "waiting" : "fail", detail: failed ? bad : good });

  if (view.config.paused) {
    add(
      "paused",
      "Payments are paused",
      true,
      "",
      "You can propose this, but it can't be paid until payments resume.",
      true,
    );
  }
  if (asset) {
    const max = show(asset.policy.maxAmount);
    add("cap", "Largest payment", broken.has("AmountExceedsCap"), `Within the limit of ${max}`, `The limit is ${max}`);
  }
  if (payment.to) {
    const self = broken.has("InvalidRecipient");
    const refused = broken.has("RecipientNotAllowed");
    const unsure = view.config.allowlistEnabled && !known && !refused;
    add(
      "recipient",
      "Recipient",
      self || refused || unsure,
      view.config.allowlistEnabled ? "An approved recipient" : "Payments can go to any address",
      self
        ? "The treasury can't pay itself"
        : refused
          ? "Not an approved recipient"
          : "Not on the list this app knows. The contract checks it before you sign.",
      unsure,
    );
  }
  if (budget) {
    const name = `${names.department(payment.department)} budget`;
    const left = show(budget.remaining);
    add(
      "budget",
      name,
      broken.has("BudgetExceeded"),
      `${left} left before this payment`,
      overWholeBudget
        ? `The whole budget is ${show(budget.limit)}`
        : `Only ${left} is left now. You can propose this, but it can't be paid until the budget starts again.`,
      !overWholeBudget,
    );
  }
  if (asset?.balance !== undefined) {
    add(
      "balance",
      "Money in the treasury",
      payment.amount > asset.balance,
      `${show(asset.balance)} available`,
      `Only ${show(asset.balance)} available. It can't be paid until more is deposited.`,
      true,
    );
  }
  return { checks, blocked: overWholeBudget || [...broken].some((code) => !LATER.has(code)) };
}
