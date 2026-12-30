import type { ProposalText } from "@/lib/api/metadata";
import type { TreasuryState } from "@/lib/contract/simulator";
import type { HistoryEntry, TreasuryInfo } from "@/lib/treasury/records";

/** One simulated treasury: the contract's storage, and what an API and an indexer would keep. */
export interface DemoTreasury {
  state: TreasuryState;
  info: TreasuryInfo;
  texts: Record<string, ProposalText>;
  /** Newest first. */
  history: HistoryEntry[];
}

export interface DemoData {
  schema: 1;
  /** How far the visitor skipped ahead, to see waiting periods end. */
  skippedMs: number;
  treasuries: Record<string, DemoTreasury>;
}

export const DEMO_STORAGE_KEY = "stellarsafe:demo";

export type DemoStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? { $big: v.toString() } : v);
const reviver = (_: string, v: unknown) =>
  v && typeof v === "object" && "$big" in v && typeof v.$big === "string" ? BigInt(v.$big) : v;

/** Keeps the demo in the visitor's browser, and shares it between their tabs. */
export class DemoStore {
  private data: DemoData | undefined;

  constructor(
    private readonly seed: (nowMs: number) => DemoData,
    private readonly storage?: DemoStorage,
    private readonly clock: () => number = Date.now,
  ) {}

  /** The current data. Change it, then call {@link save}. */
  read(): DemoData {
    if (this.data) return this.data;
    try {
      const saved = JSON.parse(this.storage?.getItem(DEMO_STORAGE_KEY) ?? "null", reviver) as DemoData | null;
      if (saved?.schema === 1) return (this.data = saved);
    } catch {
      // Unreadable, so start again below.
    }
    this.data = this.seed(this.clock());
    this.save();
    return this.data;
  }

  save() {
    try {
      this.storage?.setItem(DEMO_STORAGE_KEY, JSON.stringify(this.data, replacer));
    } catch {
      // Storage is full or blocked. The demo still works until the tab closes.
    }
  }

  /** Forget what is in memory, because another tab changed the storage. */
  reload() {
    this.data = undefined;
  }

  reset() {
    this.storage?.removeItem(DEMO_STORAGE_KEY);
    this.data = undefined;
  }

  now(): number {
    return this.clock() + this.read().skippedMs;
  }

  skip(ms: number) {
    this.read().skippedMs += ms;
    this.save();
  }
}

/** Ledger time, as the contract sees it. */
export const toSeconds = (ms: number) => BigInt(Math.floor(ms / 1000));

/** A believable ledger number: one ledger about every 5 seconds. */
export const ledgerAt = (ms: number) => Math.floor(ms / 5000) - 300_000_000;

export function randomHash(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}
