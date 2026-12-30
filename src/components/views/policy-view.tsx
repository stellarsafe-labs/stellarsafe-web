"use client";

import { Tag } from "lucide-react";
import { BudgetMeters } from "@/components/features/budget-meters";
import { LabelDialog } from "@/components/features/label-dialog";
import { Address } from "@/components/shared/address";
import { ChainBadge } from "@/components/shared/chain-badge";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { duration, money, plural, tierLines, tokenSymbol } from "@/lib/treasury/describe";
import { setAddressLabel, setDepartmentLabel, useNames } from "@/lib/treasury/labels";

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2 first:pt-0 last:pb-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PolicyView() {
  const id = useTreasuryId();
  const { data: view } = useTreasury(id);
  const names = useNames(id);
  if (!view) return <Skeleton className="h-96" />;
  const { config } = view;

  return (
    <>
      <PageHeader
        title="Rules and budgets"
        description="The contract checks these on every payment. Changing one takes a proposal that members approve."
      >
        <div className="pt-1">
          <ChainBadge ledger={view.ledger} />
        </div>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        {view.assets.map((a) => (
          <Card key={a.token}>
            <CardHeader>
              <CardTitle>Payments in {tokenSymbol(view, a.token)}</CardTitle>
              <CardDescription>How many members must approve, by size.</CardDescription>
            </CardHeader>
            <CardContent>
              <Rows
                rows={[
                  ...tierLines(view, a.token, a.policy),
                  ["Largest payment allowed", money(view, a.token, a.policy.maxAmount)],
                  [
                    "Waiting period",
                    a.timelock
                      ? `${duration(a.timelock.delay)}, from ${money(view, a.token, a.timelock.delayFrom)}`
                      : "None",
                  ],
                ]}
              />
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardHeader>
            <CardTitle>Changing the rules</CardTitle>
            <CardDescription>This covers members, budgets and everything on this page.</CardDescription>
          </CardHeader>
          <CardContent>
            <Rows
              rows={[
                ["Approvals needed", plural(config.governanceThreshold, "approval")],
                ["Waiting period", config.governanceDelay === 0n ? "None" : duration(config.governanceDelay)],
                ["Longest a proposal can stay open", duration(config.maxProposalTtl)],
                [
                  "Approvers can carry out what they approved",
                  view.independentExecutor ? "No, someone else must" : "Yes",
                ],
                ["Rules changed", plural(config.version, "time")],
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Budgets</CardTitle>
            <CardDescription>Every payment comes out of one of these.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <BudgetMeters view={view} names={names} />
            <div className="flex flex-wrap gap-2">
              {[...new Set(view.budgets.map((b) => b.department))].map((n) => (
                <LabelDialog
                  key={n}
                  subject={`Department ${n}`}
                  initial={names.department(n)}
                  onSave={(name) => setDepartmentLabel(id, n, name)}
                >
                  <Button variant="outline" size="xs">
                    <Tag aria-hidden /> Rename {names.department(n)}
                  </Button>
                </LabelDialog>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Who can be paid</CardTitle>
            <CardDescription>
              {config.allowlistEnabled
                ? "Payments can only go to approved recipients."
                : "Payments can go to any address."}
            </CardDescription>
          </CardHeader>
          {config.allowlistEnabled && (
            <CardContent className="space-y-3">
              <ul className="space-y-3">
                {view.recipients.map((r) => (
                  <li key={r} className="flex items-center justify-between gap-2">
                    <Address address={r} label={names.known(r)} avatar />
                    <LabelDialog subject={r} initial={names.known(r) ?? ""} onSave={(name) => setAddressLabel(r, name)}>
                      <Button variant="ghost" size="icon-sm" aria-label={`Name ${names.address(r)}`}>
                        <Tag />
                      </Button>
                    </LabelDialog>
                  </li>
                ))}
              </ul>
              {view.recipients.length === 0 && <p className="text-muted-foreground text-sm">None found.</p>}
              {!view.listsComplete && (
                <p className="text-muted-foreground text-xs">
                  The contract can&apos;t list its recipients. These are the ones its proposals mention, so there may be
                  more.
                </p>
              )}
            </CardContent>
          )}
        </Card>
      </div>
    </>
  );
}
