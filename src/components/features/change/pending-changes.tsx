"use client";

import Link from "next/link";
import { hasRole } from "@stellarsafe/sdk";
import { Hourglass } from "lucide-react";
import { useMe, useProposals } from "@/lib/query/hooks";
import { list, plural } from "@/lib/treasury/describe";

/** Changes to this page that are already proposed, and who to ask for more. */
export function PendingChanges({ treasuryId }: { treasuryId: string }) {
  const { items, view, names } = useProposals(treasuryId);
  const me = useMe(treasuryId);
  const open = items?.filter((i) => i.status.open && i.proposal.action.type !== "Payment") ?? [];
  const proposers =
    view?.members.filter((m) => hasRole(m.roles, "Proposer")).map((m) => names.address(m.address)) ?? [];
  return (
    <>
      {open.length > 0 && (
        <div className="border-info/30 bg-info/5 mb-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <Hourglass className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{plural(open.length, "change")} proposed, not applied yet</p>
            <ul>
              {open.map((i) => (
                <li key={i.id.toString()}>
                  <Link className="underline underline-offset-4" href={`/t/${treasuryId}/proposals/${i.id}`}>
                    {i.does}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {me && !hasRole(me.roles, "Proposer") && (
        <p className="text-muted-foreground mb-4 text-sm">
          To change something here, ask a proposer: {list(proposers).replace(/ and ([^,]*)$/, " or $1")}.
        </p>
      )}
    </>
  );
}
