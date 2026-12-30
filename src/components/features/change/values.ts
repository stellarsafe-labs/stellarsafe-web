import type { AssetPolicy, Period } from "@stellarsafe/sdk";
import { formatAmount, tryParseAmount } from "@/lib/domain/amount";

/** Turns what people type into the contract's values, and back. Undefined means not filled in yet. */

export const UNITS = { minutes: 60n, hours: 3600n, days: 86_400n } as const;
export type Unit = keyof typeof UNITS;
export interface DurationText {
  value: string;
  unit: Unit;
}

export function durationText(seconds: bigint): DurationText {
  for (const unit of ["days", "hours", "minutes"] as const) {
    if (seconds >= UNITS[unit] && seconds % UNITS[unit] === 0n) return { value: String(seconds / UNITS[unit]), unit };
  }
  return seconds === 0n ? { value: "0", unit: "days" } : { value: String((seconds + 59n) / 60n), unit: "minutes" };
}

export const parseDuration = ({ value, unit }: DurationText): bigint | undefined =>
  /^\d{1,6}$/.test(value.trim()) ? BigInt(value.trim()) * UNITS[unit] : undefined;

export const parseCount = (value: string): number | undefined =>
  /^[1-9]\d?$/.test(value.trim()) ? Number(value) : undefined;

export const amountText = (units: bigint, decimals: number) =>
  formatAmount(units, { decimals, maxFraction: decimals, grouping: false });

export const parsePositive = (value: string, decimals: number): bigint | undefined => {
  const units = tryParseAmount(value.trim(), decimals);
  return units !== null && units > 0n ? units : undefined;
};

export interface PolicyText {
  max: string;
  /** Approvals needed for the smallest payments. */
  base: string;
  /** More approvals from these amounts on. */
  levels: { from: string; approvals: string }[];
}

export const policyText = ({ maxAmount, tiers }: AssetPolicy, decimals: number): PolicyText => ({
  max: amountText(maxAmount, decimals),
  base: String(tiers[0].approvals),
  levels: tiers.slice(1).map((t) => ({ from: amountText(t.minAmount, decimals), approvals: String(t.approvals) })),
});

export function parsePolicy({ max, base, levels }: PolicyText, decimals: number): AssetPolicy | undefined {
  const maxAmount = parsePositive(max, decimals);
  const first = parseCount(base);
  const rest = levels.map((l) => ({ minAmount: parsePositive(l.from, decimals), approvals: parseCount(l.approvals) }));
  if (maxAmount === undefined || first === undefined) return undefined;
  const tiers = [{ minAmount: 0n, approvals: first }];
  for (const { minAmount, approvals } of rest) {
    if (minAmount === undefined || approvals === undefined) return undefined;
    tiers.push({ minAmount, approvals });
  }
  return { maxAmount, tiers };
}

export const periodKey = (p: Period) => (p.type === "Fixed" ? `Fixed:${p.seconds}` : p.type);

export function parsePeriod(key: string): Period {
  if (key === "CalendarQuarter") return { type: "CalendarQuarter" };
  if (key.startsWith("Fixed:")) return { type: "Fixed", seconds: BigInt(key.slice(6)) };
  return { type: "CalendarMonth" };
}
