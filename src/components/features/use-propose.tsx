"use client";

import { useRouter } from "next/navigation";
import type { KnownAction } from "@stellarsafe/sdk";
import { ActionSummary } from "@/components/features/action-summary";
import { openDays } from "@/components/features/new-proposal/schema";
import { useTx } from "@/components/tx/tx-provider";
import type { TreasuryView } from "@/lib/contract/gateway";
import { getBackend } from "@/lib/treasury/backend";
import { approvalsNeeded, duration, plural, waitingPeriod } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { useWallet } from "@/lib/wallet/wallet-provider";

const DAY = 86_400;

/** How long a proposal stays open unless its proposer chooses: two weeks, or what the rules allow. */
export function defaultDays(view: TreasuryView, action?: KnownAction): number {
  const days = openDays(view.config.maxProposalTtl, action && waitingPeriod(view, action));
  return days.includes(14) ? 14 : days.at(-1)!;
}

export interface Draft {
  action: KnownAction;
  title: string;
  description: string;
  days: number;
  /** After it is confirmed. */
  onProposed?: () => void;
}

/** Show exactly what is proposed and what it needs, have it signed, and open the new proposal. */
export function usePropose(view: TreasuryView, names: Names) {
  const run = useTx();
  const router = useRouter();
  const { ensureApiSession } = useWallet();

  return ({ action, title, description, days, onProposed }: Draft) => {
    const { gateway, records } = getBackend();
    const payment = action.type === "Payment";
    const needed = approvalsNeeded(view, action);
    const wait = waitingPeriod(view, action);
    run({
      treasuryId: view.id,
      title: payment ? "Propose this payment" : "Propose this change",
      description: `This asks the members to approve it. ${payment ? "No money moves" : "Nothing changes"} yet.`,
      summary: () => (
        <div className="space-y-3">
          <p className="font-medium">{title}</p>
          <ActionSummary action={action} view={view} names={names} />
          {needed !== undefined && (
            <p className="text-sm">
              It needs {plural(needed, "approval")}
              {wait ? `, and then a waiting period of ${duration(wait)}` : ""}.
            </p>
          )}
        </div>
      ),
      confirmLabel: "Sign and propose",
      successMessage: payment ? "Payment proposed" : "Change proposed",
      prepare: async (proposer) => {
        await ensureApiSession();
        // Saved first, so the proposal can carry the hash of exactly this text.
        const metadataHash = await records.saveText(view.id, { title, description });
        return gateway.propose(view.id, { proposer, action, ttl: BigInt(Math.floor(days * DAY)), metadataHash });
      },
      onSuccess: ({ result }) => {
        onProposed?.();
        router.push(`/t/${view.id}/proposals/${result}`);
      },
    });
  };
}
