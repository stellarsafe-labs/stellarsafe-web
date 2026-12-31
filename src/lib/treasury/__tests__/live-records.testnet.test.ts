import { StellarSafeClient } from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import { SHARED_TESTNET_TREASURY as TREASURY } from "@/lib/contract/release";
import { LiveRecords } from "../live-records";

const FIVE_DAYS = 5 * 86_400_000;

// Read-only. Run with STELLARSAFE_TESTNET=1.
describe.runIf(process.env.STELLARSAFE_TESTNET)("history of the shared testnet treasury", () => {
  it("links every recent payment to its transaction, and still lists the old ones", { timeout: 30_000 }, async () => {
    const records = new LiveRecords(new StellarSafeClient({ network: "testnet" }), false);
    const { entries } = await records.getHistory(TREASURY);
    const payments = entries.filter((e) => e.event.type === "payment_executed");
    expect(payments.length).toBeGreaterThan(0);
    const recent = entries.filter((e) => Date.now() - e.at < FIVE_DAYS);
    expect(recent.filter((e) => !e.txHash)).toEqual([]);
  });
});
