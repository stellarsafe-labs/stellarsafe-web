"use client";

import Link from "next/link";
import { CirclePause, Plus, Landmark, Search, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PageHeader } from "@/components/shared/page-header";
import { QueryError } from "@/components/shared/query-error";
import { RoleBadges } from "@/components/shared/role-badges";
import { useMyTreasuries } from "@/lib/query/hooks";
import { shortAddress } from "@/lib/stellar/address";
import { money, plural } from "@/lib/treasury/describe";
import { useWallet } from "@/lib/wallet/wallet-provider";

export function TreasuriesView() {
  const { address, status, setConnectDialogOpen } = useWallet();
  const list = useMyTreasuries();

  const actions = (
    <>
      <Button asChild variant="outline">
        <Link href="/treasuries/join">
          <Search aria-hidden /> Open by address
        </Link>
      </Button>
      <Button asChild>
        <Link href="/treasuries/new">
          <Plus aria-hidden /> Create a treasury
        </Link>
      </Button>
    </>
  );

  if (status === "restoring") return <Skeleton className="h-64" />;

  if (!address) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Wallet />
          </EmptyMedia>
          <EmptyTitle>Connect a wallet to see your treasuries</EmptyTitle>
          <EmptyDescription>Your wallet address shows which treasuries you belong to.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => setConnectDialogOpen(true)}>Connect wallet</Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <>
      <PageHeader title="Your treasuries" description="Treasuries you are a member of." actions={actions} />
      {list.error ? (
        <QueryError error={list.error} retry={() => list.refetch()} />
      ) : !list.data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : list.data.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Landmark />
            </EmptyMedia>
            <EmptyTitle>No treasuries yet</EmptyTitle>
            <EmptyDescription>
              Create one, or open one you belong to by its address. It will show up here from then on.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">{actions}</EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.map(({ id, name, view }) => {
            const me = view?.members.find((m) => m.address === address);
            const [asset] = view?.assets ?? [];
            return (
              <li key={id}>
                <Card className="focus-within:ring-ring relative h-full transition-shadow focus-within:ring-2 hover:shadow-md">
                  <CardHeader>
                    <CardTitle>
                      <Link href={`/t/${id}`} className="outline-none after:absolute after:inset-0">
                        {name ?? "Unnamed treasury"}
                      </Link>
                    </CardTitle>
                    <p className="text-muted-foreground font-mono text-xs">{shortAddress(id, 8)}</p>
                  </CardHeader>
                  <CardContent>
                    {!view ? (
                      <p className="text-muted-foreground text-sm">Couldn&apos;t read it right now.</p>
                    ) : (
                      <>
                        <p className="tabular text-2xl font-semibold tracking-tight">
                          {asset?.balance === undefined ? "—" : money(view, asset.token, asset.balance)}
                        </p>
                        <p className="text-muted-foreground text-xs">{plural(view.members.length, "member")}</p>
                      </>
                    )}
                  </CardContent>
                  <CardFooter className="justify-between gap-2">
                    {me ? (
                      <RoleBadges roles={me.roles} />
                    ) : (
                      view && <span className="text-muted-foreground text-xs">No longer a member</span>
                    )}
                    {view?.config.paused && (
                      <span className="text-warning inline-flex items-center gap-1 text-xs">
                        <CirclePause className="size-3.5" aria-hidden /> Paused
                      </span>
                    )}
                  </CardFooter>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
