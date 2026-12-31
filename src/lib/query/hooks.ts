"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProposalText } from "@/lib/api/metadata";
import type { ProposalView, TreasuryView } from "@/lib/contract/gateway";
import { getBackend } from "@/lib/treasury/backend";
import { type Context, actionTitle } from "@/lib/treasury/describe";
import { useNames } from "@/lib/treasury/labels";
import { type ProposalStatus, proposalStatus } from "@/lib/treasury/status";
import { useWallet } from "@/lib/wallet/wallet-provider";

export const qk = {
  account: ["account"] as const,
  treasuries: (address: string | null) => ["account", address, "treasuries"] as const,
  treasury: (id: string) => ["treasury", id] as const,
  view: (id: string) => ["treasury", id, "view"] as const,
  proposals: (id: string) => ["treasury", id, "proposals"] as const,
  info: (id: string) => ["treasury", id, "info"] as const,
  texts: (id: string) => ["treasury", id, "texts"] as const,
  history: (id: string) => ["treasury", id, "history"] as const,
};

/** The chain is polled, so other members' approvals show up without a reload. */
const CHAIN_POLL_MS = 15_000;

export function useTreasuryId(): string {
  const params = useParams<{ treasuryId: string }>();
  return decodeURIComponent(params.treasuryId);
}

/** The treasury's state on chain. */
export function useTreasury(id: string) {
  return useQuery({
    queryKey: qk.view(id),
    queryFn: () => getBackend().gateway.getTreasury(id),
    refetchInterval: CHAIN_POLL_MS,
  });
}

export function useTreasuryInfo(id: string) {
  return useQuery({
    queryKey: qk.info(id),
    queryFn: () => getBackend().records.getInfo(id),
    staleTime: 60_000,
  });
}

export function useHistory(id: string) {
  return useQuery({ queryKey: qk.history(id), queryFn: () => getBackend().records.getHistory(id) });
}

export interface TreasuryListItem {
  id: string;
  name?: string;
  /** Undefined when the contract could not be read. */
  view?: TreasuryView;
}

export function useMyTreasuries() {
  const { address } = useWallet();
  return useQuery({
    queryKey: qk.treasuries(address),
    enabled: !!address,
    queryFn: async (): Promise<TreasuryListItem[]> => {
      const { gateway, records } = getBackend();
      const ids = await records.listTreasuries(address!);
      return Promise.all(
        ids.map(async (id) => {
          const [view, info] = await Promise.all([
            gateway.getTreasury(id).catch(() => undefined),
            records.getInfo(id).catch(() => undefined),
          ]);
          return { id, name: info?.name, view };
        }),
      );
    },
  });
}

/** The connected wallet's membership, read from the contract. Undefined if it is not a member. */
export function useMe(id: string) {
  const { address } = useWallet();
  const { data: view } = useTreasury(id);
  return useMemo(() => view?.members.find((m) => m.address === address), [view, address]);
}

/**
 * Ledger time in milliseconds, ticking between reads. The contract decides by this clock, not by
 * the one on the user's device.
 */
export function useLedgerNow(id: string, tickMs = 15_000): number {
  const { data: view, dataUpdatedAt } = useTreasury(id);
  const [wall, setWall] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setWall(Date.now()), tickMs);
    return () => window.clearInterval(timer);
  }, [tickMs]);
  return view ? Number(view.ledgerTime) * 1000 + Math.max(0, wall - dataUpdatedAt) : wall;
}

export interface ProposalItem extends ProposalView {
  id: bigint;
  status: ProposalStatus;
  /** What it does, according to the contract. */
  does: string;
  /** What the proposer wrote. Its hash matches the one on chain. */
  text?: ProposalText;
}

/** Proposals with where each one stands and its description. */
export function useProposals(id: string, tickMs?: number) {
  const treasury = useTreasury(id);
  const proposals = useQuery({
    queryKey: qk.proposals(id),
    queryFn: () => getBackend().gateway.getProposals(id),
    refetchInterval: CHAIN_POLL_MS,
  });
  const texts = useQuery({
    queryKey: qk.texts(id),
    queryFn: () => getBackend().records.getTexts(id),
    staleTime: 30_000,
  });
  const names = useNames(id);
  const now = useLedgerNow(id, tickMs);
  const view = treasury.data;

  const items = useMemo<ProposalItem[] | undefined>(() => {
    if (!view || !proposals.data) return undefined;
    const context: Context = { view, names };
    return proposals.data.map((p) => ({
      ...p,
      id: p.proposal.id,
      status: proposalStatus(view, p, names, now),
      does: actionTitle(p.proposal.action, context),
      text: p.proposal.metadataHash ? texts.data?.[p.proposal.metadataHash] : undefined,
    }));
  }, [view, proposals.data, texts.data, names, now]);

  return {
    items,
    view,
    names,
    now,
    error: treasury.error ?? proposals.error,
    refetch: () => Promise.all([treasury.refetch(), proposals.refetch()]),
  };
}

/** Reload everything about a treasury, for example after a transaction. */
export function useRefreshTreasury() {
  const queryClient = useQueryClient();
  return async (id?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: id ? qk.treasury(id) : ["treasury"] }),
      queryClient.invalidateQueries({ queryKey: qk.account }),
    ]);
  };
}
