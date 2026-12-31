import type { Address, StellarSafeClient, StellarSafeEventWithMeta } from "@stellarsafe/sdk";
import { api, type ApiActivity } from "@/lib/api/client";
import { type ProposalText, metadataHash } from "@/lib/api/metadata";
import type { HistoryEntry, HistoryEvent, TreasuryInfo, TreasuryRecords } from "./records";

const KEY = "stellarsafe:records";
/** Ledgers in about 6.5 days. Public RPC servers forget events after 7. */
const RECENT_LEDGERS = 110_000;
/** Servers scan about 10,000 ledgers per page, so this is plenty. It only guards against looping forever. */
const MAX_PAGES = 40;

/** A cursor starts with the ledger it points to, in its upper 32 bits. */
const cursorLedger = (cursor: string) => Number(BigInt(cursor.split("-")[0]) >> 32n);

interface LocalRecords {
  /** Treasuries this browser created or opened as a member. */
  treasuries: Record<Address, { info: TreasuryInfo; members: Address[]; texts: Record<string, ProposalText> }>;
}

type RecordsStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Names, descriptions and history for real treasuries.
 *
 * Works without stellarsafe-api: names and descriptions then stay in this browser, and history is
 * what the network still remembers. With the API, they are shared and complete.
 */
export class LiveRecords implements TreasuryRecords {
  readonly shared: boolean;

  constructor(
    private readonly client: Pick<StellarSafeClient, "getLedgerTime" | "getEvents" | "treasury">,
    private readonly hasApi: boolean,
    private readonly storage?: RecordsStorage,
  ) {
    this.shared = hasApi;
  }

  async listTreasuries(member: Address) {
    const local = Object.entries(this.read().treasuries)
      .filter(([, t]) => t.members.includes(member))
      .map(([id]) => id);
    // Still show what we know while the API is down.
    const shared = this.hasApi ? await api.listTreasuries(member).catch(() => []) : [];
    return [...new Set([...local, ...shared.map((t) => t.id)])];
  }

  async remember(id: Address, member: Address) {
    this.update(id, (t) => {
      if (!t.members.includes(member)) t.members.push(member);
    });
  }

  async getInfo(id: Address): Promise<TreasuryInfo> {
    const local = this.read().treasuries[id]?.info ?? {};
    const shared = this.hasApi ? await api.getTreasury(id).catch(() => undefined) : undefined;
    return {
      name: shared?.name ?? local.name,
      description: shared?.description ?? local.description,
    };
  }

  async saveInfo(id: Address, info: TreasuryInfo) {
    if (this.hasApi) {
      const body = { name: info.name ?? null, description: info.description ?? null };
      await api.updateTreasury(id, body).catch(async (error: { status?: number }) => {
        // Not known to the API yet.
        if (error.status !== 404) throw error;
        await api.registerTreasury({ contractId: id, name: info.name, description: info.description });
      });
    }
    this.update(id, (t) => (t.info = { ...info }));
  }

  async getTexts(id: Address) {
    const texts: Record<string, ProposalText> = { ...this.read().treasuries[id]?.texts };
    const shared = this.hasApi ? await api.listProposals(id).catch(() => []) : [];
    for (const { metadataHash: onChain, metadata } of shared) {
      if (!onChain || !metadata) continue;
      const text: ProposalText = {
        title: metadata.title,
        description: metadata.description,
        category: metadata.category ?? undefined,
        externalUrl: metadata.externalUrl ?? undefined,
      };
      // Only show a text that is provably the one the proposer signed for.
      if (metadataHash(text) === onChain) texts[onChain] = text;
    }
    return texts;
  }

  async saveText(id: Address, text: ProposalText) {
    const hash = this.hasApi ? await api.saveProposalText(id, text) : metadataHash(text);
    this.update(id, (t) => (t.texts[hash] = { ...text }));
    return hash;
  }

  async getHistory(id: Address) {
    if (this.hasApi) {
      const items = await api.listActivity(id).catch(() => undefined);
      if (items) {
        const entries = items.map(fromApi).filter((e) => e !== undefined);
        const complete = await api.getTreasury(id).then(
          (t) => t.indexing.historyComplete,
          () => false,
        );
        return { entries, complete };
      }
    }
    const [recent, stored] = await Promise.all([this.recentEvents(id), this.fromProposals(id)]);
    const key = ({ event }: HistoryEntry) => `${event.type}:${"proposalId" in event.data ? event.data.proposalId : ""}`;
    const seen = new Set(recent.map(key));
    const entries = [...recent, ...stored.filter((e) => !seen.has(key(e)))];
    // If we can see the treasury being created, we can see everything since.
    const complete = recent.some((e) => e.event.type === "treasury_initialized");
    return { entries: entries.sort((a, b) => b.at - a.at), complete };
  }

  private async recentEvents(id: Address): Promise<HistoryEntry[]> {
    const { sequence } = await this.client.getLedgerTime();
    const events: StellarSafeEventWithMeta[] = [];
    let from: { startLedger: number } | { cursor: string } = { startLedger: Math.max(1, sequence - RECENT_LEDGERS) };
    // A server only looks through some of the ledgers per request, and an empty page doesn't mean the end.
    for (let page = 0; page < MAX_PAGES; page++) {
      const {
        events: found,
        cursor,
        latestLedger,
      } = await this.client.getEvents({
        contractIds: [id],
        limit: 1000,
        ...from,
      });
      events.push(...found);
      if (cursorLedger(cursor) >= latestLedger) break;
      from = { cursor };
    }
    return events.map(({ meta, ...event }) => ({
      id: meta.id,
      at: Date.parse(meta.ledgerClosedAt),
      ledger: meta.ledger,
      txHash: meta.txHash,
      event,
    }));
  }

  /** The network forgets events, but the contract keeps its proposals with their dates. */
  private async fromProposals(id: Address): Promise<HistoryEntry[]> {
    const treasury = this.client.treasury(id);
    const count = await treasury.getProposalCount();
    const starts: bigint[] = [];
    for (let start = 0n; start < count; start += 50n) starts.push(start);
    const proposals = (await Promise.all(starts.map((start) => treasury.listProposals({ start })))).flat();

    return proposals.flatMap((p) => {
      const entry = (at: bigint, event: HistoryEvent): HistoryEntry => ({
        id: `${event.type}-${p.id}`,
        at: Number(at) * 1000,
        event,
      });
      const { id: proposalId, action, proposer, expiresAt, configVersion, metadataHash } = p;
      const created = entry(p.createdAt, {
        type: "proposal_created",
        data: { proposalId, proposer, action, expiresAt, configVersion, metadataHash },
      });
      if (p.status !== "Executed" || p.closedAt === undefined) return [created];
      const { closedAt } = p;
      if (action.type !== "Payment") {
        return [created, entry(closedAt, { type: "config_updated", data: { proposalId, action } })];
      }
      const { token, to, amount, department } = action;
      const data = { proposalId, token, to, amount, department };
      return [created, entry(closedAt, { type: "payment_executed", data })];
    });
  }

  private read(): LocalRecords {
    try {
      const saved = JSON.parse(this.storage?.getItem(KEY) ?? "null") as LocalRecords | null;
      if (saved?.treasuries) return saved;
    } catch {
      // Unreadable, so start empty.
    }
    return { treasuries: {} };
  }

  private update(id: Address, change: (t: LocalRecords["treasuries"][string]) => void) {
    const data = this.read();
    change((data.treasuries[id] ??= { info: {}, members: [], texts: {} }));
    this.storage?.setItem(KEY, JSON.stringify(data));
  }
}

const EVENT_NAMES: Record<string, HistoryEvent["type"]> = {
  "treasury.initialized": "treasury_initialized",
  "treasury.paused": "paused",
  "treasury.deposited": "deposited",
  "treasury.storage_migrated": "storage_migrated",
  "member.added": "config_updated",
  "member.updated": "config_updated",
  "member.removed": "config_updated",
  "recipient.added": "config_updated",
  "recipient.removed": "config_updated",
  "policy.updated": "config_updated",
  "config.updated": "config_updated",
  "proposal.created": "proposal_created",
  "proposal.approved": "proposal_approved",
  "proposal.approval_revoked": "approval_revoked",
  "proposal.ready": "proposal_ready",
  "proposal.executed": "proposal_executed",
  "proposal.cancelled": "proposal_cancelled",
  "proposal.pruned": "proposal_pruned",
  "payment.executed": "payment_executed",
};

/** Fields that are 64- or 128-bit numbers on chain. JSON has them as strings. */
const BIG_FIELDS = new Set(
  (
    "proposalId expiresAt readyAt amount window windowSpent limit minAmount maxAmount delayFrom delay seconds " +
    "governanceDelay maxProposalTtl"
  ).split(" "),
);

function revive(value: unknown, key = ""): unknown {
  if (value === null) return undefined;
  if (Array.isArray(value)) return value.map((v) => revive(v));
  if (typeof value === "object") return Object.fromEntries(Object.entries(value!).map(([k, v]) => [k, revive(v, k)]));
  return typeof value === "string" && BIG_FIELDS.has(key) ? BigInt(value) : value;
}

/** The API stores the SDK's decoded events as JSON, under its own names. */
function fromApi(item: ApiActivity): HistoryEntry | undefined {
  const type = EVENT_NAMES[item.type];
  if (item.source !== "chain" || !type || !item.data) return undefined;
  const event = { type, data: revive(item.data) } as HistoryEvent;
  return {
    id: item.id,
    at: item.occurredAt,
    ledger: item.ledger ?? undefined,
    txHash: item.txHash ?? undefined,
    event,
  };
}
