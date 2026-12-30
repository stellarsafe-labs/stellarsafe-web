import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import { Address } from "@/components/shared/address";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TreasuryView } from "@/lib/contract/gateway";
import type { ProposalItem } from "@/lib/query/hooks";
import type { Names } from "@/lib/treasury/labels";
import { approvers } from "@/lib/treasury/permissions";

interface Props {
  item: ProposalItem;
  view: TreasuryView;
  names: Names;
}

const KINDS = {
  approved: { icon: CircleCheck, tone: "text-success", text: "Approved" },
  lost: { icon: CircleX, tone: "text-warning", text: "No longer counts" },
  open: { icon: CircleDashed, tone: "text-muted-foreground", text: "Hasn't approved" },
};

export function ApprovalsCard({ item, view, names }: Props) {
  const { proposal, status } = item;
  const { counted, lost, remaining } = approvers(item, view);
  const rows: { address: string; kind: keyof typeof KINDS }[] = status.open
    ? [
        ...counted.map((address) => ({ address, kind: "approved" as const })),
        ...lost.map((address) => ({ address, kind: "lost" as const })),
        ...remaining.filter((a) => !lost.includes(a)).map((address) => ({ address, kind: "open" as const })),
      ]
    : proposal.approvals.map((a) => ({ address: a.approver, kind: "approved" as const }));

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Who approved</CardTitle>
        {status.open && status.required !== undefined && (
          <CardDescription>
            {status.approvals} of {status.required} needed
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nobody.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map(({ address, kind }) => {
              const { icon: Icon, tone, text } = KINDS[kind];
              return (
                <li key={address} className="flex items-center justify-between gap-2">
                  <Address address={address} label={names.known(address)} avatar copy={false} link={false} />
                  <span className={`flex shrink-0 items-center gap-1 text-xs ${tone}`}>
                    <Icon className="size-4" aria-hidden /> {text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
