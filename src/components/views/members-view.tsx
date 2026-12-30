"use client";

import { type RoleName, ROLE_BITS, hasRole } from "@stellarsafe/sdk";
import { Tag, TriangleAlert } from "lucide-react";
import { AddMember, ChangeRoles, RemoveMember } from "@/components/features/change/member-changes";
import { PendingChanges } from "@/components/features/change/pending-changes";
import { LabelDialog } from "@/components/features/label-dialog";
import { Address } from "@/components/shared/address";
import { ChainBadge } from "@/components/shared/chain-badge";
import { PageHeader } from "@/components/shared/page-header";
import { RoleBadges } from "@/components/shared/role-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe, useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { ROLE_TEXT, plural } from "@/lib/treasury/describe";
import { setAddressLabel, useNames } from "@/lib/treasury/labels";
import { useWallet } from "@/lib/wallet/wallet-provider";

const ROLES = Object.keys(ROLE_BITS) as RoleName[];

export function MembersView() {
  const id = useTreasuryId();
  const { address } = useWallet();
  const { data: view } = useTreasury(id);
  const names = useNames(id);
  const me = useMe(id);
  if (!view) return <Skeleton className="h-96" />;

  const canPropose = !!me && hasRole(me.roles, "Proposer");
  const count = (role: RoleName) => view.members.filter((m) => hasRole(m.roles, role)).length;
  const mostNeeded = Math.max(
    view.config.governanceThreshold,
    ...view.assets.flatMap((a) => a.policy.tiers.map((t) => t.approvals)),
  );

  return (
    <>
      <PageHeader
        title="Members"
        description="Nobody is in charge alone. Adding, changing or removing a member takes a proposal that other members approve."
        actions={canPropose && <AddMember view={view} names={names} />}
      >
        <div className="pt-1">
          <ChainBadge ledger={view.ledger} />
        </div>
      </PageHeader>

      <PendingChanges treasuryId={id} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((role) => (
          <Card key={role} className="gap-1 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">{plural(count(role), ROLE_TEXT[role].label)}</CardTitle>
              <CardDescription>{ROLE_TEXT[role].can}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>

      {count("Approver") <= mostNeeded && (
        <Warning>
          Some proposals need {plural(mostNeeded, "approval")}, and there are {plural(count("Approver"), "approver")}.
          If one is away or loses their key, those proposals get stuck. A spare approver prevents that.
        </Warning>
      )}
      {count("Guardian") === 0 && (
        <Warning>There is no guardian, so nobody can stop a wrong proposal or pause payments in an emergency.</Warning>
      )}

      <Card className="py-0">
        <CardContent className="px-0">
          <ul className="divide-y" aria-label="Members">
            {view.members.map((m) => (
              <li key={m.address} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                <span className="flex min-w-0 items-center gap-2">
                  <Address address={m.address} label={names.known(m.address)} avatar />
                  <LabelDialog
                    subject={m.address}
                    initial={names.known(m.address) ?? ""}
                    onSave={(name) => setAddressLabel(m.address, name)}
                  >
                    <Button variant="ghost" size="icon-sm" aria-label={`Name ${names.address(m.address)}`}>
                      <Tag />
                    </Button>
                  </LabelDialog>
                  {m.address === address && <span className="text-primary text-xs font-medium">You</span>}
                </span>
                <span className="flex items-center gap-1">
                  <RoleBadges roles={m.roles} />
                  {canPropose && (
                    <>
                      <ChangeRoles member={m} view={view} names={names} />
                      <RemoveMember member={m} view={view} names={names} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="border-warning/40 bg-warning/5 mb-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm"
      role="note"
    >
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
