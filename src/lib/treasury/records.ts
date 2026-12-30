import type { Address, StellarSafeEvent } from "@stellarsafe/sdk";
import type { ProposalText } from "@/lib/api/metadata";

export interface TreasuryInfo {
  name?: string;
  description?: string;
}

/** One contract event, and the transaction it came from. */
export interface HistoryEntry {
  id: string;
  /** Milliseconds since the epoch. */
  at: number;
  ledger: number;
  txHash: string;
  event: StellarSafeEvent;
}

/**
 * What the contract doesn't store: names, descriptions, and the list of past events.
 * Display only. Never use it to decide what a member may do or whether money can move.
 */
export interface TreasuryRecords {
  /** Treasuries this address is a member of, as far as we know. */
  listTreasuries(member: Address): Promise<Address[]>;
  getInfo(id: Address): Promise<TreasuryInfo>;
  saveInfo(id: Address, info: TreasuryInfo): Promise<void>;
  /** Proposal descriptions, by the hash the proposal carries on chain. */
  getTexts(id: Address): Promise<Record<string, ProposalText>>;
  /** Store a description before proposing. Returns the hash to put in the proposal. */
  saveText(id: Address, text: ProposalText): Promise<string>;
  /** Newest first. `complete` is false when older events may be missing. */
  getHistory(id: Address): Promise<{ entries: HistoryEntry[]; complete: boolean }>;
}
