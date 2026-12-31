import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { fmtRelative } from "@/lib/format";
import type { ProposalItem } from "@/lib/query/hooks";
import type { Names } from "@/lib/treasury/labels";

interface Props {
  treasuryId: string;
  item: ProposalItem;
  names: Names;
  now: number;
  /** Waiting for the connected wallet. */
  needsYou?: boolean;
}

export function ProposalRow({ treasuryId, item, names, now, needsYou }: Props) {
  const { proposal, status, does, text } = item;
  const when = status.open
    ? `closes ${fmtRelative(Number(proposal.expiresAt) * 1000, now)}`
    : fmtRelative(Number(proposal.closedAt ?? proposal.expiresAt) * 1000, now);
  return (
    <Link
      href={`/t/${treasuryId}/proposals/${proposal.id}`}
      className="group hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-ring flex items-center gap-4 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex items-center gap-2">
          <span className="truncate font-medium">{text?.title ?? does}</span>
          {needsYou && (
            <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-medium">
              Needs you
            </span>
          )}
        </p>
        {/* The title is whatever the proposer typed, so always show what the contract says it does. */}
        {text && <p className="truncate text-sm">{does}</p>}
        <p className="text-muted-foreground truncate text-xs">
          #{proposal.id.toString()} · by {names.address(proposal.proposer)} · {when}
        </p>
        <span className="sm:hidden">
          <StatusBadge stage={status.stage} />
        </span>
      </div>
      <div className="hidden flex-col items-end gap-1 sm:flex">
        <StatusBadge stage={status.stage} />
        {status.stage === "approving" && status.required !== undefined && (
          <span className="text-muted-foreground tabular text-xs">
            {status.approvals} of {status.required} approvals
          </span>
        )}
      </div>
      <ChevronRight
        className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}
