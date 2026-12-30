import { describe, expect, it } from "vitest";
import { durationText, parseDuration, parsePeriod, parsePolicy, periodKey, policyText } from "../change/values";

describe("values people type", () => {
  it("shows a duration the way it was entered, and reads it back exactly", () => {
    for (const s of [0n, 60n, 90n * 60n, 36n * 3600n, 86_400n, 30n * 86_400n]) {
      expect(parseDuration(durationText(s))).toBe(s);
    }
    expect(durationText(172_800n)).toEqual({ value: "2", unit: "days" });
    expect(parseDuration({ value: "1.5", unit: "days" })).toBeUndefined();
    expect(parseDuration({ value: "", unit: "days" })).toBeUndefined();
  });

  it("round-trips a payment policy without changing it", () => {
    const policy = {
      maxAmount: 20_000_1234567n,
      tiers: [
        { minAmount: 0n, approvals: 1 },
        { minAmount: 500_0000000n, approvals: 2 },
      ],
    };
    expect(parsePolicy(policyText(policy, 7), 7)).toEqual(policy);
  });

  it("waits for a complete policy", () => {
    const ok = { max: "10", base: "1", levels: [{ from: "5", approvals: "2" }] };
    expect(parsePolicy(ok, 7)).toBeDefined();
    expect(parsePolicy({ ...ok, max: "" }, 7)).toBeUndefined();
    expect(parsePolicy({ ...ok, levels: [{ from: "5", approvals: "" }] }, 7)).toBeUndefined();
    expect(parsePolicy({ ...ok, base: "0" }, 7)).toBeUndefined();
    expect(parsePolicy({ ...ok, max: "1.12345678" }, 7)).toBeUndefined();
  });

  it("round-trips budget periods", () => {
    for (const p of [
      { type: "CalendarMonth" },
      { type: "CalendarQuarter" },
      { type: "Fixed", seconds: 604_800n },
    ] as const) {
      expect(parsePeriod(periodKey(p))).toEqual(p);
    }
  });
});
