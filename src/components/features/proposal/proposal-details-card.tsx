import { Fingerprint } from "lucide-react";
import { ActionSummary } from "@/components/features/action-summary";
import { Address } from "@/components/shared/address";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TreasuryView } from "@/lib/contract/gateway";
import { fmtDateTime } from "@/lib/format";
import type { ProposalItem } from "@/lib/query/hooks";
import type { Names } from "@/lib/treasury/labels";

interface Props {
  item: ProposalItem;
  view: TreasuryView;
  names: Names;
}

export function ProposalDetailsCard({ item, view, names }: Props) {
  const { proposal, text } = item;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {text?.description && <p className="text-sm text-pretty whitespace-pre-wrap">{text.description}</p>}
        <ActionSummary action={proposal.action} view={view} names={names} />
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground mb-1">Proposed by</dt>
            <dd>
              <Address address={proposal.proposer} label={names.known(proposal.proposer)} avatar />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground mb-1">Proposed on</dt>
            <dd className="font-medium">{fmtDateTime(Number(proposal.createdAt) * 1000)}</dd>
          </div>
        </dl>
        {proposal.metadataHash && (
          <p className="text-muted-foreground flex items-start gap-2 text-xs">
            <Fingerprint className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {text ? (
              <span>
                The title and description match the fingerprint the proposer signed (
                <code>{proposal.metadataHash.slice(0, 16)}…</code>), so nobody has changed them.
              </span>
            ) : (
              <span>The proposer added a description, but this app can&apos;t find it.</span>
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
