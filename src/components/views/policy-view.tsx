"use client";

import { hasRole } from "@stellarsafe/sdk";
import { Tag } from "lucide-react";
import { BudgetMeters } from "@/components/features/budget-meters";
import { PendingChanges } from "@/components/features/change/pending-changes";
import {
  AddBudget,
  AddRecipient,
  AddToken,
  ChangeAllowlist,
  ChangeBudget,
  ChangeIndependentExecutor,
  ChangeOpenTime,
  ChangePaymentRules,
  ChangePaymentWait,
  ChangeRuleWait,
  ChangeThreshold,
  RemoveBudget,
  RemovePaymentRules,
  RemoveRecipient,
} from "@/components/features/change/rule-changes";
import { LabelDialog } from "@/components/features/label-dialog";
import { Address } from "@/components/shared/address";
import { ChainBadge } from "@/components/shared/chain-badge";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe, useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { duration, money, plural, tierLines, tokenSymbol } from "@/lib/treasury/describe";
import { setAddressLabel, setDepartmentLabel, useNames } from "@/lib/treasury/labels";

function Rows({ rows }: { rows: [label: string, value: string, change?: React.ReactNode][] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map(([label, value, change]) => (
        <div key={label} className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 py-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="flex items-center gap-1 font-medium">
            {value}
            {change}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PolicyView() {
  const id = useTreasuryId();
  const { data: view } = useTreasury(id);
  const names = useNames(id);
  const me = useMe(id);
  if (!view) return <Skeleton className="h-96" />;
  const { config } = view;
  const props = { view, names };
  /** Only offer changes to people who can propose them. */
  const change = (control: React.ReactNode) => (me && hasRole(me.roles, "Proposer") ? control : undefined);

  return (
    <>
      <PageHeader
        title="Rules and budgets"
        description="The contract checks these on every payment. Changing one takes a proposal that members approve."
        actions={change(<AddToken {...props} />)}
      >
        <div className="pt-1">
          <ChainBadge ledger={view.ledger} />
        </div>
      </PageHeader>

      <PendingChanges treasuryId={id} />

      <div className="grid gap-6 lg:grid-cols-2">
        {view.assets.map((a) => (
          <Card key={a.token}>
            <CardHeader>
              <CardTitle>Payments in {tokenSymbol(view, a.token)}</CardTitle>
              <CardDescription>How many members must approve, by size.</CardDescription>
              {change(
                <CardAction>
                  <ChangePaymentRules asset={a} {...props} />
                  <RemovePaymentRules asset={a} {...props} />
                </CardAction>,
              )}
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
                    change(<ChangePaymentWait asset={a} {...props} />),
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
                [
                  "Approvals needed",
                  plural(config.governanceThreshold, "approval"),
                  change(<ChangeThreshold {...props} />),
                ],
                [
                  "Waiting period",
                  config.governanceDelay === 0n ? "None" : duration(config.governanceDelay),
                  change(<ChangeRuleWait {...props} />),
                ],
                [
                  "Longest a proposal can stay open",
                  duration(config.maxProposalTtl),
                  change(<ChangeOpenTime {...props} />),
                ],
                [
                  "Approvers can carry out what they approved",
                  view.independentExecutor ? "No, someone else must" : "Yes",
                  change(<ChangeIndependentExecutor {...props} />),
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
            <BudgetMeters
              view={view}
              names={names}
              actions={(b) =>
                change(
                  <>
                    <ChangeBudget budget={b} {...props} />
                    <RemoveBudget budget={b} {...props} />
                  </>,
                )
              }
            />
            <div className="flex flex-wrap gap-2">
              {view.assets.length > 0 && change(<AddBudget {...props} />)}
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
            {change(
              <CardAction>
                <ChangeAllowlist {...props} />
              </CardAction>,
            )}
          </CardHeader>
          {config.allowlistEnabled && (
            <CardContent className="space-y-3">
              <ul className="space-y-3">
                {view.recipients.map((r) => (
                  <li key={r} className="flex items-center justify-between gap-2">
                    <Address address={r} label={names.known(r)} avatar />
                    <span className="flex items-center">
                      <LabelDialog
                        subject={r}
                        initial={names.known(r) ?? ""}
                        onSave={(name) => setAddressLabel(r, name)}
                      >
                        <Button variant="ghost" size="icon-sm" aria-label={`Name ${names.address(r)}`}>
                          <Tag />
                        </Button>
                      </LabelDialog>
                      {change(<RemoveRecipient recipient={r} {...props} />)}
                    </span>
                  </li>
                ))}
              </ul>
              {change(<AddRecipient {...props} />)}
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
