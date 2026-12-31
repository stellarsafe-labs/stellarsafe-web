"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FilePlus2, Inbox, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PageHeader } from "@/components/shared/page-header";
import { QueryError } from "@/components/shared/query-error";
import { ProposalRow } from "@/components/features/proposal-row";
import { hasRole } from "@stellarsafe/sdk";
import { useMe, useProposals, useTreasuryId } from "@/lib/query/hooks";
import { actionAddress } from "@/lib/treasury/describe";
import { needsYou } from "@/lib/treasury/permissions";
import { useWallet } from "@/lib/wallet/wallet-provider";

type Filter = "mine" | "open" | "closed" | "all";

export function ProposalsView() {
  const id = useTreasuryId();
  const { address } = useWallet();
  const me = useMe(id);
  const { items, view, names, now, error, refetch } = useProposals(id);
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const all = items ?? [];
    const open = all.filter((i) => i.status.open);
    return {
      mine: view ? open.filter((i) => needsYou(i, view, address)) : [],
      open,
      closed: all.filter((i) => !i.status.open),
      all,
    };
  }, [items, view, address]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = groups[filter];
    if (!q) return list;
    return list.filter((i) =>
      [`#${i.id}`, i.does, i.text?.title, i.text?.description, actionAddress(i.proposal.action)].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  }, [groups, filter, query]);

  return (
    <>
      <PageHeader
        title="Proposals"
        description="Every payment and every rule change starts here. Nothing happens until enough members approve it."
        actions={
          me &&
          hasRole(me.roles, "Proposer") && (
            <Button asChild>
              <Link href={`/t/${id}/proposals/new`}>
                <FilePlus2 aria-hidden /> New payment
              </Link>
            </Button>
          )
        }
      />

      {error && !items ? (
        <QueryError error={error} retry={refetch} />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <ToggleGroup
              type="single"
              variant="outline"
              value={filter}
              onValueChange={(v) => v && setFilter(v as Filter)}
              aria-label="Filter proposals"
            >
              <ToggleGroupItem value="mine">Needs you ({groups.mine.length})</ToggleGroupItem>
              <ToggleGroupItem value="open">Open ({groups.open.length})</ToggleGroupItem>
              <ToggleGroupItem value="closed">Closed</ToggleGroupItem>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
            </ToggleGroup>
            <InputGroup className="sm:w-72">
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Search title, name or #number"
                aria-label="Search proposals"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </InputGroup>
          </div>

          <Card className="gap-0 py-0">
            {!items || !view ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : visible.length === 0 ? (
              <Empty className="py-14">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Inbox />
                  </EmptyMedia>
                  <EmptyTitle>
                    {query ? "No matches" : filter === "mine" ? "Nothing needs you right now" : "No proposals here"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {filter === "mine" && !address
                      ? "Connect your wallet to see what is waiting for you."
                      : "New proposals show up here for every member."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="divide-y" aria-label="Proposals">
                {visible.map((i) => (
                  <li key={i.id.toString()}>
                    <ProposalRow
                      treasuryId={id}
                      item={i}
                      names={names}
                      now={now}
                      needsYou={needsYou(i, view, address)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
