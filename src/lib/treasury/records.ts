import type { Address, EventPayloads, StellarSafeEventType } from "@stellarsafe/sdk";
import type { ProposalText } from "@/lib/api/metadata";

export interface TreasuryInfo {
  name?: string;
  description?: string;
}

/** Contract events, without the details we can't always recover. */
type HistoryPayloads = Omit<EventPayloads, "payment_executed" | "config_updated"> & {
  payment_executed: Omit<EventPayloads["payment_executed"], "window" | "windowSpent">;
  config_updated: Omit<EventPayloads["config_updated"], "version">;
};
export type HistoryEvent = {
  [K in StellarSafeEventType]: { readonly type: K; readonly data: HistoryPayloads[K] };
}[StellarSafeEventType];

/** Something that happened in a treasury. */
export interface HistoryEntry {
  id: string;
  /** Milliseconds since the epoch. */
  at: number;
  /** Missing when it was worked out from a proposal, because the event itself is gone. */
  ledger?: number;
  txHash?: string;
  event: HistoryEvent;
}

/**
 * What the contract doesn't store: names, descriptions, and the list of past events.
 * Display only. Never use it to decide what a member may do or whether money can move.
 */
export interface TreasuryRecords {
  /** Whether other members see the names and descriptions saved here. If not, they stay in this browser. */
  readonly shared: boolean;
  /** Treasuries this address is a member of, as far as we know. */
  listTreasuries(member: Address): Promise<Address[]>;
  /** Remember that an address belongs to a treasury, so it shows in their list. */
  remember?(id: Address, member: Address): Promise<void>;
  getInfo(id: Address): Promise<TreasuryInfo>;
  saveInfo(id: Address, info: TreasuryInfo): Promise<void>;
  /** Proposal descriptions, by the hash the proposal carries on chain. */
  getTexts(id: Address): Promise<Record<string, ProposalText>>;
  /** Store a description before proposing. Returns the hash to put in the proposal. */
  saveText(id: Address, text: ProposalText): Promise<string>;
  /** Newest first. `complete` is false when older events may be missing. */
  getHistory(id: Address): Promise<{ entries: HistoryEntry[]; complete: boolean }>;
}
