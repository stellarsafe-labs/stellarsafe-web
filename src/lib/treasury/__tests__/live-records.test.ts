import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { metadataHash } from "@/lib/api/metadata";
import { PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import { LiveRecords } from "../live-records";

const { ada, ben } = PEOPLE;
const text = { title: "Rent", description: "January" };
const payment = { type: "Payment", token: USDC, to: VENDORS.cloud.address, amount: 5n, department: 1 } as const;
const base = {
  proposer: ada.address,
  createdAt: 1000n,
  expiresAt: 9000n,
  configVersion: 1,
  approvals: [],
  metadataHash: undefined,
};
/** What the contract still holds. */
const PROPOSALS = [
  { ...base, id: 0n, action: payment, status: "Executed", closedAt: 3000n },
  { ...base, id: 1n, action: { type: "Unpause" }, status: "Executed", closedAt: 4000n },
  { ...base, id: 2n, action: payment, status: "Pending" },
];
const META = { id: "ev", ledger: 77, txHash: "ab", ledgerClosedAt: "1970-01-01T00:50:00.000Z" };

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}
/** A cursor at a ledger, as RPC servers write it. */
const cursor = (ledger: number) => `${BigInt(ledger) << 32n}-0`;

function records({ hasApi = false, events = [] as unknown[], storage = memory() } = {}) {
  const client = {
    getLedgerTime: async () => ({ sequence: 200_000 }),
    getEvents: vi.fn<(query: object) => Promise<object>>(async () => ({
      events,
      cursor: cursor(200_000),
      latestLedger: 200_000,
    })),
    treasury: () => ({ getProposalCount: async () => 3n, listProposals: async () => PROPOSALS }),
  };
  return { client, storage, records: new LiveRecords(client as never, hasApi, storage) };
}
afterEach(() => vi.restoreAllMocks());

describe("without an API", () => {
  it("keeps names, descriptions and memberships in this browser", async () => {
    const { records: r, storage } = records();
    await r.saveInfo(NEBULA, { name: "Parish" });
    const hash = await r.saveText(NEBULA, text);
    await r.remember(NEBULA, ada.address);
    await r.remember(NEBULA, ada.address);

    const reopened = records({ storage }).records;
    expect(hash).toBe(metadataHash(text));
    expect(await reopened.getInfo(NEBULA)).toMatchObject({ name: "Parish" });
    expect(await reopened.getTexts(NEBULA)).toEqual({ [hash]: text });
    expect(await reopened.listTreasuries(ada.address)).toEqual([NEBULA]);
    expect(await reopened.listTreasuries(ben.address)).toEqual([]);
  });

  it("starts empty when the saved data is unreadable", async () => {
    const storage = memory();
    storage.setItem("stellarsafe:records", "{oops");
    expect(await records({ storage }).records.getTexts(NEBULA)).toEqual({});
  });

  it("rebuilds history from the contract's proposals, and says it is not complete", async () => {
    const { entries, complete } = await records().records.getHistory(NEBULA);
    expect(complete).toBe(false);
    expect(entries.map((e) => [e.event.type, e.at])).toEqual([
      ["config_updated", 4_000_000],
      ["payment_executed", 3_000_000],
      ["proposal_created", 1_000_000],
      ["proposal_created", 1_000_000],
      ["proposal_created", 1_000_000],
    ]);
  });

  it("prefers the real event over the rebuilt one, so nothing shows twice", async () => {
    const event = { type: "payment_executed", data: { ...payment, proposalId: 0n }, meta: META };
    const { client, records: r } = records({ events: [event] });
    const paid = (await r.getHistory(NEBULA)).entries.filter((e) => e.event.type === "payment_executed");
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ ledger: 77, txHash: "ab", at: 3_000_000 });
    // RPC servers refuse a start ledger they no longer have.
    expect(client.getEvents).toHaveBeenCalledWith(
      expect.objectContaining({ contractIds: [NEBULA], startLedger: 90_000 }),
    );
  });
});

describe("paging through events", () => {
  const created = { type: "treasury_initialized", data: { members: [] }, meta: META };

  it("keeps going after an empty page, because servers only scan part of the range at a time", async () => {
    const { client, records: r } = records();
    client.getEvents
      .mockResolvedValueOnce({ events: [], cursor: cursor(100_000), latestLedger: 200_000 })
      .mockResolvedValueOnce({ events: [created], cursor: cursor(110_000), latestLedger: 200_000 });
    const { entries, complete } = await r.getHistory(NEBULA);
    expect(client.getEvents.mock.calls.map(([q]) => q)).toEqual([
      expect.objectContaining({ startLedger: 90_000 }),
      expect.objectContaining({ cursor: cursor(100_000) }),
      expect.objectContaining({ cursor: cursor(110_000) }),
    ]);
    expect(entries.map((e) => e.event.type)).toContain("treasury_initialized");
    // It goes back to the treasury's creation, so nothing is missing.
    expect(complete).toBe(true);
  });
});

describe("with an API", () => {
  it("only shows a description that matches the hash on chain", async () => {
    const metadata = { ...text, category: null, externalUrl: null };
    vi.spyOn(api, "listProposals").mockResolvedValue([
      { metadataHash: metadataHash(text), metadata },
      { metadataHash: metadataHash({ ...text, title: "Other" }), metadata: { ...metadata, title: "Forged" } },
    ] as never);
    const texts = await records({ hasApi: true }).records.getTexts(NEBULA);
    expect(Object.values(texts).map((t) => t.title)).toEqual(["Rent"]);
  });

  it("turns the API's activity back into contract events", async () => {
    vi.spyOn(api, "listActivity").mockResolvedValue([
      {
        id: "1",
        type: "payment.executed",
        source: "chain",
        occurredAt: 5000,
        ledger: 9,
        txHash: "cd",
        data: { proposalId: "4", token: USDC, to: VENDORS.cloud.address, amount: "12", department: 1 },
      },
      { id: "2", type: "metadata.updated", source: "api", occurredAt: 6000, ledger: null, txHash: null, data: {} },
    ] as never);
    vi.spyOn(api, "getTreasury").mockResolvedValue({ indexing: { historyComplete: true } } as never);
    const history = await records({ hasApi: true }).records.getHistory(NEBULA);
    expect(history.complete).toBe(true);
    expect(history.entries).toHaveLength(1);
    expect(history.entries[0].event).toMatchObject({
      type: "payment_executed",
      data: { proposalId: 4n, amount: 12n, department: 1 },
    });
  });

  it("falls back to the network and this browser while the API is down", async () => {
    for (const call of ["listActivity", "getTreasury", "listTreasuries", "listProposals"] as const) {
      vi.spyOn(api, call).mockRejectedValue(new Error("down"));
    }
    const { records: r } = records({ hasApi: true });
    await r.remember(NEBULA, ada.address);
    expect(await r.listTreasuries(ada.address)).toEqual([NEBULA]);
    expect((await r.getHistory(NEBULA)).entries).toHaveLength(5);
    expect(await r.getTexts(NEBULA)).toEqual({});
  });
});
