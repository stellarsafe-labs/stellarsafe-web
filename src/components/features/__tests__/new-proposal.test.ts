import { describe, expect, it } from "vitest";
import type { TreasuryView } from "@/lib/contract/gateway";
import { PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA, seedDemo } from "@/lib/demo/seed";
import { DemoStore } from "@/lib/demo/store";
import { demoBackend } from "@/lib/treasury/backend";
import { makeNames } from "@/lib/treasury/labels";
import { paymentChecks } from "../new-proposal/payment-checks";
import { openDays, paymentSchema } from "../new-proposal/schema";

const schema = paymentSchema(7);
const messages = (value: unknown) => schema.safeParse(value).error?.issues.map((i) => i.message) ?? [];

describe("paymentSchema", () => {
  const valid = {
    title: "Rent",
    description: "",
    token: USDC,
    recipient: VENDORS.cloud.address,
    amount: "12.5",
    department: "1",
    days: "14",
  };

  it("accepts a valid payment", () => {
    expect(messages(valid)).toEqual([]);
  });
  it.each([
    ["0", "zero"],
    ["-1", "negative"],
    ["1.12345678", "more than 7 decimals"],
    ["abc", "not a number"],
  ])("rejects amount %s (%s)", (amount) => {
    expect(messages({ ...valid, amount })).toEqual(["Enter an amount greater than 0 (up to 7 decimals)"]);
  });
  it("uses the token's own decimals", () => {
    expect(paymentSchema(2).safeParse({ ...valid, amount: "1.123" }).success).toBe(false);
  });
  it("requires a budget and a real recipient", () => {
    expect(messages({ ...valid, department: "", recipient: "G123" })).toEqual([
      "Enter a valid Stellar address (starts with G or C)",
      "Choose the budget this payment comes from",
    ]);
  });
});

describe("openDays", () => {
  const DAY = 86_400n;
  it("stays within the contract's limit", () => {
    expect(openDays(30n * DAY)).toEqual([1, 3, 7, 14, 30]);
    expect(openDays(7n * DAY)).toEqual([1, 3, 7]);
    expect(openDays(DAY / 2n)).toEqual([0.5]);
  });
  it("leaves time after the waiting period", () => {
    expect(openDays(30n * DAY, DAY)).toEqual([3, 7, 14, 30]);
  });
});

describe("paymentChecks", () => {
  const names = makeNames({ addresses: {}, departments: {} }, NEBULA);
  const pay = { token: USDC, to: VENDORS.design.address, amount: 100_0000000n, department: 2 };
  async function check(change: Partial<typeof pay> = {}, edit: (v: TreasuryView) => TreasuryView = (v) => v) {
    const { gateway } = demoBackend(new DemoStore(seedDemo, undefined, () => Date.UTC(2026, 11, 30, 12)));
    const { checks, blocked } = paymentChecks(edit(await gateway.getTreasury(NEBULA)), { ...pay, ...change }, names);
    return { blocked, bad: checks.filter((c) => c.status !== "pass").map((c) => [c.id, c.status]) };
  }

  it("passes a normal payment", async () => {
    expect(await check()).toEqual({ blocked: false, bad: [] });
  });
  it("blocks a recipient that is not approved, and the treasury itself", async () => {
    expect(await check({ to: PEOPLE.guest.address })).toEqual({ blocked: true, bad: [["recipient", "fail"]] });
    expect(await check({ to: NEBULA })).toMatchObject({ blocked: true });
  });
  it("lets the contract decide about a recipient when the list may be incomplete", async () => {
    const partial = (v: TreasuryView) => ({ ...v, listsComplete: false });
    expect(await check({ to: PEOPLE.guest.address }, partial)).toEqual({
      blocked: false,
      bad: [["recipient", "waiting"]],
    });
  });
  it("blocks a payment above the largest one allowed", async () => {
    expect((await check({ amount: 20_001_0000000n })).blocked).toBe(true);
  });
  it("blocks a payment that is more than the whole budget, because it could never be paid", async () => {
    expect(await check({ amount: 4001_0000000n })).toEqual({ blocked: true, bad: [["budget", "fail"]] });
  });
  it("only warns when the budget has too little left for now, or payments are paused", async () => {
    expect(await check({ amount: 3000_0000000n })).toEqual({ blocked: false, bad: [["budget", "waiting"]] });
    const paused = (v: TreasuryView) => ({ ...v, config: { ...v.config, paused: true } });
    expect(await check({}, paused)).toEqual({ blocked: false, bad: [["paused", "waiting"]] });
  });
  it("does not complain about fields that are still empty", async () => {
    expect(await check({ to: "", department: -1 })).toEqual({ blocked: false, bad: [] });
  });
});
