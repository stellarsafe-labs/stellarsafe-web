import { type Payment, hasRole } from "@stellarsafe/sdk";
import { Send } from "lucide-react";
import { PolicyChecks } from "@/components/shared/policy-checks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TreasuryView } from "@/lib/contract/gateway";
import { approvalsNeeded, duration, plural, waitingPeriod } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { paymentChecks } from "./payment-checks";

interface Props {
  view: TreasuryView;
  names: Names;
  /** Undefined until there is an amount. */
  payment?: Payment;
  formId: string;
  disabled: boolean;
}

/** What it will take for this payment to go out. */
export function PaymentPreview({ view, names, payment, formId, disabled }: Props) {
  const action = payment && ({ type: "Payment", ...payment } as const);
  const needed = action && approvalsNeeded(view, action);
  const delay = action && waitingPeriod(view, action);
  const result = payment && paymentChecks(view, payment, names);
  const approvers = view.members.filter((m) => hasRole(m.roles, "Approver"));
  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle>What it needs</CardTitle>
        <CardDescription>Based on this treasury&apos;s rules.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {needed === undefined ? (
          <p className="text-muted-foreground text-sm">Enter an amount to see how many approvals it needs.</p>
        ) : (
          <div className="bg-muted/50 rounded-lg p-3 text-sm">
            <p className="text-lg font-semibold">{plural(needed, "approval")}</p>
            <p className="text-muted-foreground">from {approvers.map((m) => names.address(m.address)).join(", ")}</p>
            {delay && (
              <p className="mt-2">
                Then it waits <strong className="font-medium">{duration(delay)}</strong> before it can be paid.
              </p>
            )}
          </div>
        )}
        {result && <PolicyChecks checks={result.checks} />}
        <p className="text-muted-foreground text-xs">
          No money moves now. The rules are checked again when the payment is carried out.
        </p>
        <Button type="submit" form={formId} className="w-full" disabled={disabled || result?.blocked}>
          <Send aria-hidden /> Review
        </Button>
      </CardContent>
    </Card>
  );
}
