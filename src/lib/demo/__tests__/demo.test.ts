import { type KnownAction, isContractError } from "@stellarsafe/sdk";
import { describe, expect, it, vi } from "vitest";
import { TreasuryNotFoundError } from "@/lib/contract/gateway";
import { DemoGateway } from "../gateway";
import { PEOPLE, USDC, VENDORS } from "../people";
import { DemoRecords } from "../records";
import { NEBULA, ORBIT, seedDemo } from "../seed";
import { type DemoStorage, DemoStore } from "../store";

const NOW = Date.UTC(2026, 11, 30, 12);
const HOUR = 3_600_000;
const { ada, ben, chloe, dev, eve } = PEOPLE;
const sign = async (xdr: string) => xdr;

function memoryStorage(): DemoStorage {
  const items = new Map<string, string>();
  return {
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v),
    removeItem: (k) => void items.delete(k),
  };
}

function open(storage?: DemoStorage, now = NOW) {
  const store = new DemoStore(seedDemo, storage, () => now);
  return { store, gateway: new DemoGateway(store), records: new DemoRecords(store) };
}

/** Finds a sample proposal by its title. */
async function sample({ gateway, records }: ReturnType<typeof open>, title: string) {
  const texts = await records.getTexts(NEBULA);
  const list = await gateway.getProposals(NEBULA);
  return list.find((p) => p.proposal.status !== "Executed" && texts[p.proposal.metadataHash!]?.title === title)!;
}

describe("sample data", () => {
  // The contract's rules are enforced while seeding, so a date that breaks them throws.
  it.each([
    ["the first second of a month", Date.UTC(2027, 0, 1, 0, 0, 1)],
    ["early on the 1st", Date.UTC(2027, 2, 1, 3)],
    ["the 11th, when the budget change lands", Date.UTC(2026, 10, 11, 8)],
    ["the end of a short month", Date.UTC(2028, 1, 29, 23, 59)],
    ["mid-month", NOW],
  ])("follows the contract's rules on %s, and shows every situation", async (_, now) => {
    const demo = open(undefined, now);
    const blocker = async (title: string) => (await sample(demo, title)).state.blockedBy?.name;
    expect(await blocker("Brand refresh, final milestone")).toBeUndefined();
    expect(await blocker("Extra servers for load testing")).toBe("InsufficientApprovals");
    expect(await blocker("Winter hackathon prizes")).toBe("TimelockActive");
    expect(await blocker("Security audit deposit")).toBe("BudgetExceeded");
    expect(await blocker("Meetup venue deposit")).toBe("ProposalExpired");
    const reset = await sample(demo, "Contractor payout, milestone 3");
    expect([reset.proposal.approvals.length, reset.state.approvals]).toEqual([2, 0]);
  });

  it("has a history that adds up to the balance", async () => {
    const { gateway, records } = open();
    const { entries } = await records.getHistory(NEBULA);
    let sum = 0n;
    for (const { event } of entries) {
      if (event.type === "deposited") sum += event.data.amount;
      if (event.type === "payment_executed") sum -= event.data.amount;
    }
    expect((await gateway.getTreasury(NEBULA)).assets[0].balance).toBe(sum);
    expect(entries.every((e, i) => i === 0 || e.at <= entries[i - 1].at)).toBe(true);
    expect(entries.every((e) => e.at <= NOW)).toBe(true);
  });
});

describe("demo gateway", () => {
  const payment: KnownAction = {
    type: "Payment",
    token: USDC,
    to: VENDORS.design.address,
    amount: 6_000_000_000n,
    department: 2,
  };

  it("runs a payment from proposal to transfer, and changes nothing until it is signed", async () => {
    const { gateway, records } = open();
    const before = (await gateway.getTreasury(NEBULA)).assets[0].balance!;
    const metadataHash = await records.saveText(NEBULA, { title: "Posters", description: "" });
    const draft = await gateway.propose(NEBULA, {
      proposer: chloe.address,
      action: payment,
      ttl: 86_400n,
      metadataHash,
    });
    expect((await gateway.getTreasury(NEBULA)).proposalCount).toBe(draft.result);

    const stages: string[] = [];
    const { result: id } = await draft.submit(sign, (s) => stages.push(s));
    expect(stages).toEqual(["signing", "submitting"]);
    for (const by of [ben, dev]) await (await gateway.approve(NEBULA, by.address, id)).submit(sign);
    const { hash } = await (await gateway.execute(NEBULA, ada.address, id)).submit(sign);

    const after = await gateway.getTreasury(NEBULA);
    expect(before - after.assets[0].balance!).toBe(payment.amount);
    expect((await gateway.getProposal(NEBULA, id)).proposal.status).toBe("Executed");
    const { entries } = await records.getHistory(NEBULA);
    expect(entries.slice(0, 2).map((e) => [e.event.type, e.txHash])).toEqual([
      ["proposal_executed", hash],
      ["payment_executed", hash],
    ]);
  });

  it("rejects before asking for a signature", async () => {
    const { gateway } = open();
    const propose = gateway.propose(NEBULA, { proposer: ben.address, action: payment, ttl: 86_400n });
    await expect(propose).rejects.toSatisfy((e) => isContractError(e, "Unauthorized"));
  });

  it("changes nothing when the wallet refuses to sign", async () => {
    const demo = open();
    const { proposal } = await sample(demo, "Brand refresh, final milestone");
    const write = await demo.gateway.execute(NEBULA, ada.address, proposal.id);
    await expect(write.submit(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect((await demo.gateway.getProposal(NEBULA, proposal.id)).proposal.status).toBe("Pending");
  });

  it("checks again on submit, so two tabs can't pay the same proposal twice", async () => {
    const demo = open();
    const { proposal } = await sample(demo, "Brand refresh, final milestone");
    const first = await demo.gateway.execute(NEBULA, ada.address, proposal.id);
    const second = await demo.gateway.execute(NEBULA, dev.address, proposal.id);
    await first.submit(sign);
    await expect(second.submit(sign)).rejects.toSatisfy((e) => isContractError(e, "ProposalNotPending"));
  });

  it("lets a visitor skip ahead to see a waiting period end", async () => {
    const demo = open();
    const { proposal } = await sample(demo, "Winter hackathon prizes");
    await expect(demo.gateway.execute(NEBULA, ada.address, proposal.id)).rejects.toSatisfy((e) =>
      isContractError(e, "TimelockActive"),
    );
    demo.store.skip(15 * HOUR);
    await expect(demo.gateway.execute(NEBULA, ada.address, proposal.id)).resolves.toBeDefined();
  });

  it("lets only the guardian pause, which stops payments", async () => {
    const demo = open();
    await expect(demo.gateway.pause(NEBULA, ada.address)).rejects.toSatisfy((e) => isContractError(e, "Unauthorized"));
    await (await demo.gateway.pause(NEBULA, eve.address)).submit(sign);
    expect((await demo.gateway.getTreasury(NEBULA)).config.paused).toBe(true);
    expect((await sample(demo, "Brand refresh, final milestone")).state.blockedBy?.name).toBe("Paused");
  });

  it("creates a treasury that its members can find", async () => {
    const { gateway, records } = open();
    const write = await gateway.deploy(chloe.address, {
      members: [{ address: chloe.address, roles: 7 }],
      governanceThreshold: 1,
      governanceDelay: 0n,
      maxProposalTtl: 86_400n,
      allowlistEnabled: false,
      allowlist: [],
      assetPolicies: [],
      budgets: [],
    });
    expect(await records.listTreasuries(chloe.address)).toEqual([NEBULA]);
    const { result: id } = await write.submit(sign);
    expect(id).toBe(write.result);
    await records.saveInfo(id, { name: "Choir" });
    expect(await records.listTreasuries(chloe.address)).toEqual([NEBULA, id]);
    expect(await records.getInfo(id)).toEqual({ name: "Choir" });
    expect((await records.getHistory(id)).entries.map((e) => e.event.type)).toEqual(["treasury_initialized"]);
  });

  it("says when a treasury does not exist", async () => {
    const { gateway, records } = open();
    await expect(gateway.getTreasury("CNOPE")).rejects.toBeInstanceOf(TreasuryNotFoundError);
    await expect(records.getInfo("CNOPE")).rejects.toBeInstanceOf(TreasuryNotFoundError);
  });
});

describe("demo storage", () => {
  it("keeps changes between visits and shares them with other tabs", async () => {
    const storage = memoryStorage();
    const tab1 = open(storage);
    const tab2 = open(storage);
    await tab2.gateway.getTreasury(NEBULA);
    await (await tab1.gateway.deposit(NEBULA, ada.address, USDC, 5n)).submit(sign);
    const balance = async (t: typeof tab1) => (await t.gateway.getTreasury(NEBULA)).assets[0].balance;
    expect(await balance(tab2)).toBe((await balance(tab1))! - 5n);
    tab2.store.reload();
    expect(await balance(tab2)).toBe(await balance(tab1));

    tab1.store.reset();
    expect(await balance(tab1)).toBe((await balance(tab2))! - 5n);
  });

  it("starts again from unreadable data, and works when storage is blocked", async () => {
    const storage = memoryStorage();
    storage.setItem("stellarsafe:demo", "{broken");
    expect((await open(storage).gateway.getTreasury(ORBIT)).members).toHaveLength(3);

    const blocked = {
      ...memoryStorage(),
      setItem: vi.fn(() => {
        throw new Error("QuotaExceeded");
      }),
    };
    expect((await open(blocked).gateway.getTreasury(ORBIT)).members).toHaveLength(3);
  });
});
