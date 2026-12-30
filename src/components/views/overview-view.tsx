"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, CircleCheck, Coins, FilePlus2, Inbox, Scale, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PageHeader } from "@/components/shared/page-header";
import { ChainBadge } from "@/components/shared/chain-badge";
import { Stat } from "@/components/shared/stat";
import { BudgetMeters } from "@/components/features/budget-meters";
import { PauseButton } from "@/components/features/pause";
import { ProposalRow } from "@/components/features/proposal-row";
import { DepositDialog } from "@/components/features/deposit-dialog";
import { HISTORY_META, describeEvent } from "@/components/features/history-describe";
import { OutflowChart } from "@/components/charts/outflow-chart";
import { hasRole } from "@stellarsafe/sdk";
import { fmtRelative } from "@/lib/format";
import { useHistory, useMe, useProposals, useTreasuryId, useTreasuryInfo } from "@/lib/query/hooks";
import { duration, money, plural, tierLines } from "@/lib/treasury/describe";
import { needsYou } from "@/lib/treasury/permissions";
import type { Stage } from "@/lib/treasury/status";
import { shortAddress } from "@/lib/stellar/address";
import { cn } from "@/lib/utils";
import { useWallet } from "@/lib/wallet/wallet-provider";

const ORDER: Stage[] = ["ready", "approving", "waiting", "blocked"];

export function OverviewView() {
  const id = useTreasuryId();
  const { address } = useWallet();
  const info = useTreasuryInfo(id);
  const me = useMe(id);
  const { items, view, names, now } = useProposals(id);
  const history = useHistory(id);

  const open = useMemo(
    () =>
      (items ?? [])
        .filter((i) => i.status.open)
        .map((item) => ({ item, mine: !!view && needsYou(item, view, address) }))
        .sort(
          (a, b) =>
            Number(b.mine) - Number(a.mine) ||
            ORDER.indexOf(a.item.status.stage) - ORDER.indexOf(b.item.status.stage) ||
            Number(a.item.proposal.expiresAt - b.item.proposal.expiresAt),
        ),
    [items, view, address],
  );

  if (!view) return <OverviewSkeleton />;

  const [asset] = view.assets;
  const count = (stage: Stage) => open.filter((o) => o.item.status.stage === stage).length;
  const mine = open.filter((o) => o.mine).length;
  const events = history.data?.entries;
  // A payment is recorded as both "paid" and "carried out". One line is enough here.
  const recent = events?.filter((e) => e.event.type !== "proposal_executed").slice(0, 6);

  return (
    <>
      <PageHeader
        title={info.data ? (info.data.name ?? `Treasury ${shortAddress(id)}`) : <Skeleton className="h-8 w-64" />}
        description={info.data?.description}
        actions={
          <>
            <PauseButton treasuryId={id} />
            <DepositDialog view={view} />
            {me && hasRole(me.roles, "Proposer") && (
              <Button asChild>
                <Link href={`/t/${id}/proposals/new`}>
                  <FilePlus2 aria-hidden /> New payment
                </Link>
              </Button>
            )}
          </>
        }
      >
        <div className="pt-1">
          <ChainBadge ledger={view.ledger} />
        </div>
      </PageHeader>

      <section aria-label="Key figures" className="mb-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Stat
          label="Money in the treasury"
          icon={Coins}
          value={asset ? (asset.balance === undefined ? "Unknown" : money(view, asset.token, asset.balance)) : "None"}
          hint={
            view.assets.length > 1
              ? view.assets
                  .slice(1)
                  .map((a) => (a.balance === undefined ? "Unknown" : money(view, a.token, a.balance)))
                  .join(" · ")
              : "Held by the contract"
          }
        />
        <Stat
          label="Needs you"
          icon={Inbox}
          value={address ? mine : "—"}
          hint={address ? (mine ? "Waiting for your signature" : "Nothing right now") : "Connect a wallet to see"}
        />
        <Stat
          label="Ready to carry out"
          icon={CircleCheck}
          value={count("ready")}
          hint={count("waiting") ? `${count("waiting")} more in a waiting period` : "Approved and allowed now"}
        />
        <Stat
          label="Members"
          icon={Users}
          value={view.members.length}
          hint={`${plural(view.members.filter((m) => hasRole(m.roles, "Approver")).length, "approver")}`}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="gap-0 pb-0">
            <CardHeader className="border-b pb-4">
              <CardTitle>Open proposals</CardTitle>
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/t/${id}/proposals`}>
                    View all <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="px-0">
              {!items ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
              ) : open.length === 0 ? (
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <CircleCheck />
                    </EmptyMedia>
                    <EmptyTitle>All clear</EmptyTitle>
                    <EmptyDescription>Nothing is waiting for a decision.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="divide-y">
                  {open.slice(0, 6).map((o) => (
                    <li key={o.item.id.toString()}>
                      <ProposalRow treasuryId={id} item={o.item} names={names} now={now} needsYou={o.mine} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {asset?.info.details && (
            <Card>
              <CardHeader>
                <CardTitle>Paid out each month</CardTitle>
                <CardDescription>In {asset.info.details.symbol}, last 6 months</CardDescription>
              </CardHeader>
              <CardContent>
                {events ? (
                  <OutflowChart
                    payments={events.flatMap(({ at, event }) =>
                      event.type === "payment_executed" && event.data.token === asset.token
                        ? [{ at, amount: event.data.amount }]
                        : [],
                    )}
                    symbol={asset.info.details.symbol}
                    decimals={asset.info.details.decimals}
                    now={now}
                  />
                ) : (
                  <Skeleton className="h-56" />
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Budgets</CardTitle>
            </CardHeader>
            <CardContent>
              <BudgetMeters view={view} names={names} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scale className="size-4" aria-hidden /> Rules
              </CardTitle>
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/t/${id}/policies`}>Details</Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                {asset &&
                  tierLines(view, asset.token, asset.policy).map(([range, approvals]) => (
                    <div key={range} className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{range}</dt>
                      <dd className="shrink-0 font-medium">{approvals}</dd>
                    </div>
                  ))}
                {asset?.timelock && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      Waiting period from {money(view, asset.token, asset.timelock.delayFrom)}
                    </dt>
                    <dd className="shrink-0 font-medium">{duration(asset.timelock.delay)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2 border-t pt-2">
                  <dt className="text-muted-foreground">Rule changes</dt>
                  <dd className="shrink-0 font-medium">{plural(view.config.governanceThreshold, "approval")}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Payments can go to</dt>
                  <dd className="font-medium">
                    {view.config.allowlistEnabled ? "approved recipients" : "any address"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/t/${id}/activity`}>History</Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {!recent ? (
                <Skeleton className="h-32" />
              ) : (
                <ol className="space-y-3">
                  {recent.map((e) => {
                    const m = HISTORY_META[e.event.type];
                    return (
                      <li key={e.id} className="flex gap-3 text-sm">
                        <m.icon className={cn("mt-0.5 size-4 shrink-0", m.tone)} aria-hidden />
                        <div className="min-w-0">
                          <p className="line-clamp-2">{describeEvent(e.event, { view, names })}</p>
                          <p className="text-muted-foreground text-xs">{fmtRelative(e.at, now)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading treasury">
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 lg:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
