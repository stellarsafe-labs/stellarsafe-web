// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NOW, choose, show, startDemo } from "@/components/__tests__/harness";
import { NEWCOMER, PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import type { HistoryEntry, HistoryEvent } from "@/lib/treasury/records";
import { ActivityView } from "../activity-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);
const downloadFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/format", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/format")>()),
  downloadFile,
}));

const { ada, ben, dev, guest } = PEOPLE;
const at = (events: HistoryEvent[]): HistoryEntry[] =>
  events.map((event, i) => ({
    id: `ev-${i}`,
    at: NOW - i * 60_000,
    ledger: 2000 + i,
    txHash: `${i}`.padStart(64, "b"),
    event,
  }));
const deposit: HistoryEvent = {
  type: "deposited",
  data: { token: USDC, from: guest.address, amount: 1_0000000n },
};
const addFarah = { type: "AddMember", member: NEWCOMER.address, roles: 2 } as const;
const payment = { token: USDC, to: VENDORS.cloud.address, amount: 100_0000000n, department: 1 };

/** Two of each category. */
const MIXED: HistoryEvent[] = [
  {
    type: "proposal_created",
    data: {
      proposalId: 1n,
      proposer: dev.address,
      action: { type: "Payment", ...payment },
      expiresAt: 0n,
      configVersion: 1,
      metadataHash: undefined,
    },
  },
  { type: "proposal_approved", data: { proposalId: 1n, approver: ada.address, approvals: 1 } as never },
  { type: "config_updated", data: { proposalId: 2n, action: addFarah } },
  deposit,
  { type: "payment_executed", data: { proposalId: 1n, ...payment } },
  {
    type: "config_updated",
    data: { proposalId: 3n, action: { type: "SetGovernanceThreshold", threshold: 3 } },
  },
];

async function open(events: HistoryEvent[], complete = true) {
  startDemo({ records: { getHistory: async () => ({ entries: at(events), complete }) } });
  show(<ActivityView />);
  await screen.findByText(events.length === 1 ? "1 event" : `${events.length} events`);
}
const items = () => screen.queryAllByRole("listitem");
const exportButton = () => screen.getByRole("button", { name: /Export CSV/ });
const csv = () => (downloadFile.mock.calls[0][1] as string).split("\r\n");
const csvEvents = () =>
  csv()
    .slice(1)
    .map((r) => r.split(",")[1]);

beforeEach(() => downloadFile.mockClear());
afterEach(cleanup);

describe("ActivityView", () => {
  it("shows every event by default, in plain words", async () => {
    await open(MIXED);
    expect(items()).toHaveLength(6);
    expect(screen.getByText("Dev Raman proposed #1: Pay 100 USDC to Nimbus Cloud")).toBeInTheDocument();
    expect(screen.getByText("Paid 100 USDC to Nimbus Cloud")).toBeInTheDocument();
    expect(screen.getByText("Changed: Add Farah Idris as approver")).toBeInTheDocument();
  });

  it.each([
    ["Payments and deposits", ["deposited", "payment_executed"]],
    ["Proposals and approvals", ["proposal_created", "proposal_approved"]],
    ["Rule changes", ["config_updated", "config_updated"]],
  ])("filters to %s", async (category, types) => {
    await open(MIXED);
    await choose("Type", category);
    expect(items()).toHaveLength(2);
    expect(screen.getByText("2 events")).toBeInTheDocument();
    await userEvent.setup().click(exportButton());
    expect(csvEvents()).toEqual(types);
  });

  it("filters by member, and returns to the full list", async () => {
    await open(MIXED);
    await choose("Member", "Ada Okafor");
    expect(items()).toHaveLength(1);
    await choose("Member", "Anyone");
    expect(items()).toHaveLength(6);
  });

  it("shows an empty state and disables export when a category has no events", async () => {
    await open([deposit, deposit]);
    expect(exportButton()).toBeEnabled();
    await choose("Type", "Rule changes");
    expect(screen.getByText("No matching events")).toBeInTheDocument();
    expect(screen.getByText("0 events")).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
  });

  it("shows 50 events at first and loads older ones on demand", async () => {
    await open(Array.from({ length: 120 }, () => deposit));
    const user = userEvent.setup();
    expect(items()).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: "Load older events" }));
    expect(items()).toHaveLength(100);
    await user.click(screen.getByRole("button", { name: "Load older events" }));
    expect(items()).toHaveLength(120);
    expect(screen.queryByRole("button", { name: "Load older events" })).not.toBeInTheDocument();
  });

  it("exports all filtered events, including ones not yet loaded", async () => {
    await open(Array.from({ length: 80 }, () => deposit));
    await userEvent.setup().click(exportButton());
    expect(downloadFile).toHaveBeenCalledOnce();
    expect(downloadFile.mock.calls[0][0]).toBe(`stellarsafe-history-${NEBULA.slice(0, 8)}.csv`);
    const [header, first] = csv();
    expect(header).toBe("timestamp_utc,event,actor,actor_name,proposal_id,description,ledger,tx_hash");
    expect(first).toBe(
      `${new Date(NOW).toISOString()},deposited,${guest.address},Guest,,Guest deposited 1 USDC,2000,${"0".padStart(64, "b")}`,
    );
    expect(csvEvents()).toHaveLength(80);
  });

  it("says when older events may be missing", async () => {
    await open([deposit], false);
    expect(screen.getByText(/Some older events may be missing/)).toBeInTheDocument();
    cleanup();
    await open([deposit], true);
    expect(screen.queryByText(/Some older events may be missing/)).not.toBeInTheDocument();
  });

  it("disables export when there are no events", async () => {
    await open([]);
    expect(exportButton()).toBeDisabled();
  });

  it("disables export until the treasury has loaded", async () => {
    startDemo({
      records: { getHistory: async () => ({ entries: at(MIXED), complete: true }) },
      gateway: { getTreasury: () => new Promise(() => {}) },
    });
    show(<ActivityView />);
    await screen.findByText("6 events");
    expect(exportButton()).toBeDisabled();
  });

  it("describes every kind of event in the sample history", async () => {
    startDemo({ as: ben });
    show(<ActivityView />);
    await screen.findAllByRole("listitem");
    expect(screen.queryByText(/undefined|Unknown/)).not.toBeInTheDocument();
  });
});
