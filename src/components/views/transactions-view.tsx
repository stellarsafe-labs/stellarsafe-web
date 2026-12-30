"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Download, ExternalLink, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PageHeader } from "@/components/shared/page-header";
import { QueryError } from "@/components/shared/query-error";
import { Stat } from "@/components/shared/stat";
import { IncompleteHistory } from "@/components/shared/incomplete-history";
import type { Address } from "@stellarsafe/sdk";
import { formatAmount } from "@/lib/domain/amount";
import { isDemo } from "@/lib/config";
import { explorer } from "@/lib/stellar/network";
import { downloadFile, fmtDateTime, fmtIso, toCsv } from "@/lib/format";
import { useHistory, useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { money } from "@/lib/treasury/describe";
import { useNames } from "@/lib/treasury/labels";
import type { HistoryEntry } from "@/lib/treasury/records";
import { cn } from "@/lib/utils";

type Dir = "all" | "in" | "out";
const PAGE = 25;

interface Transfer {
  id: string;
  direction: "in" | "out";
  at: number;
  ledger?: number;
  txHash?: string;
  token: Address;
  amount: bigint;
  counterparty: Address;
  proposalId?: bigint;
  department?: number;
}

/** The events that moved money. */
function transfers(entries: HistoryEntry[]): Transfer[] {
  return entries.flatMap(({ event, ...entry }): Transfer[] => {
    if (event.type === "deposited") {
      const { token, amount, from } = event.data;
      return [{ ...entry, direction: "in", token, amount, counterparty: from }];
    }
    if (event.type === "payment_executed") {
      const { token, amount, to, proposalId, department } = event.data;
      return [{ ...entry, direction: "out", token, amount, counterparty: to, proposalId, department }];
    }
    return [];
  });
}

export function TransactionsView() {
  const id = useTreasuryId();
  const history = useHistory(id);
  const { data: view } = useTreasury(id);
  const names = useNames(id);
  const [dir, setDir] = useState<Dir>("all");
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => history.data && transfers(history.data.entries), [history.data]);
  const rows = useMemo(() => (all ?? []).filter((t) => dir === "all" || t.direction === dir), [all, dir]);
  // Different tokens can't be added up, so the totals are for the treasury's first token.
  const main = view?.assets[0]?.token;
  const total = (direction: Transfer["direction"]) =>
    (all ?? []).filter((t) => t.direction === direction && t.token === main).reduce((sum, t) => sum + t.amount, 0n);

  // Anyone can send tokens straight to a contract. That raises the balance without telling the contract.
  const balance = view?.assets[0]?.balance;
  const unrecorded = history.data?.complete && balance !== undefined ? balance - total("in") + total("out") : 0n;

  const exportCsv = () => {
    if (!view) return;
    downloadFile(
      `stellarsafe-payments-${id.slice(0, 8)}.csv`,
      toCsv(
        rows.map((t) => {
          const details = view.assets.find((a) => a.token === t.token)?.info.details;
          return {
            timestamp_utc: fmtIso(t.at),
            direction: t.direction,
            // Without the token's decimals, the only honest number is the raw one.
            amount: details
              ? formatAmount(t.amount, { decimals: details.decimals, grouping: false, maxFraction: details.decimals })
              : undefined,
            amount_smallest_unit: t.amount.toString(),
            asset: details?.symbol,
            token_contract: t.token,
            counterparty: t.counterparty,
            counterparty_name: names.known(t.counterparty),
            proposal_id: t.proposalId?.toString(),
            department: t.department === undefined ? undefined : names.department(t.department),
            ledger: t.ledger,
            tx_hash: t.txHash,
          };
        }),
      ),
    );
  };

  return (
    <>
      <PageHeader
        title="Payments and deposits"
        description="All the money that went in and out of this treasury."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!view || rows.length === 0}>
            <Download aria-hidden /> Export CSV
          </Button>
        }
      />

      {view && main && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label="Deposited" icon={ArrowDownLeft} value={money(view, main, total("in"))} />
          <Stat label="Paid out" icon={ArrowUpRight} value={money(view, main, total("out"))} />
          <Stat label="Payments and deposits" icon={Receipt} value={all?.length ?? "—"} />
        </div>
      )}
      {view && main && unrecorded > 0n && (
        <p className="text-muted-foreground mb-4 text-sm">
          The treasury also received {money(view, main, unrecorded)} sent straight to its address. Those transfers
          don&apos;t go through the contract, so they are not listed here.
        </p>
      )}
      {history.data && !history.data.complete && <IncompleteHistory />}

      <div className="mb-4">
        <ToggleGroup
          type="single"
          variant="outline"
          value={dir}
          onValueChange={(v) => v && setDir(v as Dir)}
          aria-label="Filter by direction"
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          <ToggleGroupItem value="out">Outgoing</ToggleGroupItem>
          <ToggleGroupItem value="in">Incoming</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {history.error ? (
        <QueryError error={history.error} retry={() => history.refetch()} />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            {!all || !view ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <Empty className="py-14">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Receipt />
                  </EmptyMedia>
                  <EmptyTitle>No payments yet</EmptyTitle>
                  <EmptyDescription>Deposits and payments will show up here.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Date</TableHead>
                      <TableHead>Counterparty</TableHead>
                      <TableHead className="hidden lg:table-cell">Reference</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="hidden pr-4 text-right md:table-cell">Transaction</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, limit).map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="text-muted-foreground pl-4 whitespace-nowrap">
                          {fmtDateTime(t.at)}
                        </TableCell>
                        <TableCell>
                          <span className="flex items-center gap-2">
                            {t.direction === "in" ? (
                              <ArrowDownLeft className="text-success size-4 shrink-0" aria-label="Incoming" />
                            ) : (
                              <ArrowUpRight className="text-muted-foreground size-4 shrink-0" aria-label="Outgoing" />
                            )}
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{names.address(t.counterparty)}</span>
                              <span className="text-muted-foreground block font-mono text-xs">
                                {t.counterparty.slice(0, 6)}…{t.counterparty.slice(-4)}
                              </span>
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {t.proposalId !== undefined ? (
                            <Link
                              href={`/t/${id}/proposals/${t.proposalId}`}
                              className="text-primary underline underline-offset-4"
                            >
                              #{t.proposalId.toString()}
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">Deposit</span>
                          )}
                          {t.department !== undefined && (
                            <span className="text-muted-foreground"> · {names.department(t.department)}</span>
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "tabular text-right font-medium whitespace-nowrap",
                            t.direction === "in" && "text-success",
                          )}
                        >
                          {t.direction === "in" ? "+" : "−"}
                          {money(view, t.token, t.amount)}
                        </TableCell>
                        <TableCell className="hidden pr-4 text-right md:table-cell">
                          {!t.txHash ? (
                            <span className="text-muted-foreground text-xs">Not available</span>
                          ) : isDemo ? (
                            <span className="text-muted-foreground font-mono text-xs" title={t.txHash}>
                              {t.txHash.slice(0, 10)}…
                            </span>
                          ) : (
                            <a
                              href={explorer.tx(t.txHash)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
                            >
                              {t.txHash.slice(0, 10)}… <ExternalLink className="size-3" aria-hidden />
                              <span className="sr-only">Open transaction in explorer</span>
                            </a>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {rows.length > limit && (
                  <div className="border-t p-3 text-center">
                    <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                      Show more ({rows.length - limit} remaining)
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
