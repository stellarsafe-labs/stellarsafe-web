"use client";

import { Ban, Check, OctagonX, ThumbsUp, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTx } from "@/components/tx/tx-provider";
import { ActionSummary } from "@/components/features/action-summary";
import type { TreasuryView } from "@/lib/contract/gateway";
import { fmtDateTime } from "@/lib/format";
import type { ProposalItem } from "@/lib/query/hooks";
import { getBackend } from "@/lib/treasury/backend";
import { duration, waitingPeriod } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { permissions } from "@/lib/treasury/permissions";
import { useWallet } from "@/lib/wallet/wallet-provider";

interface Props {
  treasuryId: string;
  item: ProposalItem;
  view: TreasuryView;
  names: Names;
}

/** Everything the connected member can do with this proposal. Shows nothing they can't do. */
export function ProposalActions({ treasuryId, item, view, names }: Props) {
  const run = useTx();
  const { address } = useWallet();
  const { gateway } = getBackend();
  const { id, proposal, status } = item;
  const can = permissions(item, view, address);
  const payment = proposal.action.type === "Payment";
  const delay = waitingPeriod(view, proposal.action);

  const summary = (extra?: React.ReactNode) => (
    <div className="space-y-3">
      <ActionSummary action={proposal.action} view={view} names={names} />
      {extra && <p className="text-sm">{extra}</p>}
    </div>
  );
  const afterApproving = (count: number) => {
    const { required = 0 } = status;
    if (count < required) return `This will be approval ${count} of ${required}.`;
    if (delay) {
      return `This is the last approval needed. A waiting period of ${duration(delay)} starts, and then it can be carried out.`;
    }
    return `This is the last approval needed. It can be carried out right away, until ${fmtDateTime(Number(proposal.expiresAt) * 1000)}.`;
  };

  if (!Object.values(can).some(Boolean)) return null;

  return (
    <div className="flex flex-wrap gap-2 lg:justify-end">
      {can.withdraw && (
        <Button
          variant="outline"
          onClick={() =>
            run({
              treasuryId,
              title: "Withdraw your proposal",
              description: "This closes it for good. To do this later you need a new proposal.",
              summary: () => summary(),
              confirmLabel: "Sign and withdraw",
              destructive: true,
              successMessage: `Proposal #${id} withdrawn`,
              prepare: (me) => gateway.cancel(treasuryId, me, id),
            })
          }
        >
          <Ban aria-hidden /> Withdraw
        </Button>
      )}
      {can.veto && (
        <Button
          variant="destructive"
          onClick={() =>
            run({
              treasuryId,
              title: "Veto this proposal",
              description:
                "As a guardian you can stop this proposal, whatever its approvals. This closes it for good, and everyone can see that you did it.",
              summary: () => summary(),
              confirmLabel: "Sign and veto",
              destructive: true,
              successMessage: `You vetoed proposal #${id}`,
              prepare: (me) => gateway.cancel(treasuryId, me, id),
            })
          }
        >
          <OctagonX aria-hidden /> Veto
        </Button>
      )}
      {can.revoke && (
        <Button
          variant="outline"
          onClick={() =>
            run({
              treasuryId,
              title: "Take back your approval",
              description: "Your approval stops counting. You can approve again while the proposal is open.",
              summary: () => summary(),
              confirmLabel: "Sign and take back",
              successMessage: "Approval taken back",
              prepare: (me) => gateway.revokeApproval(treasuryId, me, id),
            })
          }
        >
          <Undo2 aria-hidden /> Take back approval
        </Button>
      )}
      {can.approve && (
        <Button
          variant={can.execute ? "outline" : "default"}
          onClick={() =>
            run({
              treasuryId,
              title: payment ? "Approve this payment" : "Approve this rule change",
              description: "Check every detail. Your signature agrees to exactly this.",
              summary: (approvals: number) => summary(afterApproving(approvals)),
              confirmLabel: "Sign approval",
              successMessage: `You approved proposal #${id}`,
              prepare: (me) => gateway.approve(treasuryId, me, id),
            })
          }
        >
          <ThumbsUp aria-hidden /> Approve
        </Button>
      )}
      {can.execute && (
        <Button
          onClick={() =>
            run({
              treasuryId,
              title: payment ? "Pay now" : "Apply this change",
              description: payment
                ? "The money leaves the treasury. This can't be undone."
                : "The treasury's rules change as soon as this is confirmed.",
              summary: () => summary(),
              confirmLabel: payment ? "Sign and pay" : "Sign and apply",
              successMessage: payment ? "Payment sent" : "Change applied",
              prepare: (me) => gateway.execute(treasuryId, me, id),
            })
          }
        >
          <Check aria-hidden /> {payment ? "Pay now" : "Apply change"}
        </Button>
      )}
    </div>
  );
}
