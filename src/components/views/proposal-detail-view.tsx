"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CircleX } from "lucide-react";
import { ApprovalsCard } from "@/components/features/proposal/approvals-card";
import { ProgressCard } from "@/components/features/proposal/progress-card";
import { ProposalActions } from "@/components/features/proposal/proposal-actions";
import { ProposalDetailsCard } from "@/components/features/proposal/proposal-details-card";
import { ChainBadge } from "@/components/shared/chain-badge";
import { QueryError } from "@/components/shared/query-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProposals, useTreasuryId } from "@/lib/query/hooks";

export function ProposalDetailView() {
  const treasuryId = useTreasuryId();
  const params = useParams<{ proposalId: string }>();
  const { items, view, names, now, error, refetch } = useProposals(treasuryId, 1000);

  if (error && !items) return <QueryError error={error} retry={refetch} />;
  if (!items || !view) return <DetailSkeleton />;
  const item = items.find((i) => i.id.toString() === params.proposalId);
  if (!item) {
    return (
      <Alert>
        <CircleX aria-hidden />
        <AlertTitle>There is no proposal #{params.proposalId}</AlertTitle>
        <AlertDescription>
          Old closed proposals can be cleared from the contract. The treasury&apos;s history may still mention it.{" "}
          <Link className="underline" href={`/t/${treasuryId}/proposals`}>
            Back to proposals
          </Link>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link href={`/t/${treasuryId}/proposals`}>
          <ArrowLeft aria-hidden /> Proposals
        </Link>
      </Button>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge stage={item.status.stage} />
            <ChainBadge ledger={view.ledger} />
            <span className="text-muted-foreground font-mono text-sm">#{item.id.toString()}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">
            {item.text?.title ?? item.does}
          </h1>
          {item.text && <p className="text-lg break-words">{item.does}</p>}
        </div>
        <ProposalActions treasuryId={treasuryId} item={item} view={view} names={names} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <ProgressCard item={item} view={view} names={names} now={now} />
          <ProposalDetailsCard item={item} view={view} names={names} />
        </div>
        <ApprovalsCard item={item} view={view} names={names} />
      </div>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-10 w-96 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
