// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NOW, show, startDemo } from "@/components/__tests__/harness";
import { PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import type { HistoryEntry } from "@/lib/treasury/records";
import { TransactionsView } from "../transactions-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);
const downloadFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/format", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/format")>()),
  downloadFile,
}));

function transfer(i: number, direction: "in" | "out", token = USDC): HistoryEntry {
  const amount = BigInt(10 + i) * 10_000_000n;
  return {
    id: `tx-${i}`,
    at: NOW - i * 60_000,
    ledger: 1000 + i,
    txHash: `${i}`.padStart(64, "a"),
    event:
      direction === "in"
        ? { type: "deposited", data: { token, amount, from: PEOPLE.guest.address } }
        : {
            type: "payment_executed",
            data: { proposalId: BigInt(i), token, amount, to: VENDORS.cloud.address, department: 1 },
          },
  };
}
/** `n` transfers alternating out/in, starting with out. */
const make = (n: number) => Array.from({ length: n }, (_, i) => transfer(i, i % 2 === 0 ? "out" : "in"));

async function open(entries: HistoryEntry[]) {
  startDemo({ records: { getHistory: async () => ({ entries, complete: true }) } });
  show(<TransactionsView />);
  await (entries.length ? screen.findByRole("table") : screen.findByText("No payments yet"));
}
const bodyRows = () => screen.getAllByRole("row").length - 1; // minus the header row
const exportButton = () => screen.getByRole("button", { name: /Export CSV/ });
const csv = () => (downloadFile.mock.calls[0][1] as string).split("\r\n");

beforeEach(() => downloadFile.mockClear());
afterEach(cleanup);

describe("TransactionsView", () => {
  it("shows 25 rows at a time and loads more on demand", async () => {
    await open(make(60));
    const user = userEvent.setup();
    expect(bodyRows()).toBe(25);
    await user.click(screen.getByRole("button", { name: "Show more (35 remaining)" }));
    expect(bodyRows()).toBe(50);
    await user.click(screen.getByRole("button", { name: "Show more (10 remaining)" }));
    expect(bodyRows()).toBe(60);
    expect(screen.queryByRole("button", { name: /Show more/ })).not.toBeInTheDocument();
  });

  it("does not offer more when everything fits on one page", async () => {
    await open(make(25));
    expect(bodyRows()).toBe(25);
    expect(screen.queryByRole("button", { name: /Show more/ })).not.toBeInTheDocument();
  });

  it("paginates the filtered rows, not the full list", async () => {
    await open(make(60));
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "Incoming" }));
    expect(bodyRows()).toBe(25);
    expect(within(screen.getAllByRole("row")[1]).getByLabelText("Incoming")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show more (5 remaining)" }));
    expect(bodyRows()).toBe(30);
  });

  it("exports every row matching the current filter", async () => {
    await open(make(60));
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "Outgoing" }));
    await user.click(exportButton());

    expect(downloadFile).toHaveBeenCalledOnce();
    expect(downloadFile.mock.calls[0][0]).toBe(`stellarsafe-payments-${NEBULA.slice(0, 8)}.csv`);
    const [header, ...rows] = csv();
    expect(header).toBe(
      "timestamp_utc,direction,amount,amount_smallest_unit,asset,token_contract,counterparty,counterparty_name,proposal_id,department,ledger,tx_hash",
    );
    // All 30 outgoing rows, including those not yet revealed by "Show more".
    expect(rows).toHaveLength(30);
    expect(rows[0]).toBe(
      [
        new Date(NOW).toISOString(),
        "out",
        "10",
        "100000000",
        "USDC",
        USDC,
        VENDORS.cloud.address,
        "Nimbus Cloud",
        "0",
        "Engineering",
        "1000",
        "0".padStart(64, "a"),
      ].join(","),
    );
    expect(rows.every((r) => r.split(",")[1] === "out")).toBe(true);
  });

  it("never guesses an amount for a token it doesn't know", async () => {
    await open([transfer(0, "out", PEOPLE.guest.address)]);
    expect(within(screen.getAllByRole("row")[1]).getByText(/100000000 units of/)).toBeInTheDocument();
    await userEvent.setup().click(exportButton());
    expect(csv()[1].split(",").slice(2, 5)).toEqual(["", "100000000", ""]);
  });

  it("only adds up amounts of the same token", async () => {
    await open([transfer(0, "out"), transfer(2, "out", PEOPLE.guest.address), transfer(1, "in")]);
    expect(screen.getByText("Paid out").parentElement!.parentElement).toHaveTextContent("10 USDC");
  });

  it("accounts for money that was sent straight to the treasury's address", async () => {
    const { gateway } = startDemo();
    const { balance } = (await gateway.getTreasury(NEBULA)).assets[0];
    // 11 in and 10 out are on record, so the rest of the balance came some other way.
    await open([transfer(0, "out"), transfer(1, "in")]);
    const rest = Number((balance! - 1_0000000n) / 1_000_000n) / 10;
    expect(screen.getByText(/sent straight to its address/)).toHaveTextContent(`${rest.toLocaleString("en")} USDC`);
  });

  it("says nothing about direct transfers when the history adds up", async () => {
    startDemo();
    show(<TransactionsView />);
    await screen.findByRole("table");
    expect(screen.queryByText(/sent straight to its address/)).not.toBeInTheDocument();
  });

  it("disables export when there are no rows", async () => {
    await open([]);
    expect(exportButton()).toBeDisabled();
  });

  it("disables export when the filter leaves no rows", async () => {
    await open([transfer(0, "out")]);
    expect(exportButton()).toBeEnabled();
    await userEvent.setup().click(screen.getByRole("radio", { name: "Incoming" }));
    expect(exportButton()).toBeDisabled();
  });

  it("disables export while loading", () => {
    startDemo({ records: { getHistory: () => new Promise(() => {}) } });
    show(<TransactionsView />);
    expect(exportButton()).toBeDisabled();
  });
});
