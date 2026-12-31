// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { show, signDialog, startDemo } from "@/components/__tests__/harness";
import { TreasuryShell } from "@/components/app/treasury-shell";
import { PEOPLE } from "@/lib/demo/people";
import { NEBULA, ORBIT } from "@/lib/demo/seed";
import { JoinView } from "../join-view";
import { MembersView } from "../members-view";
import { OverviewView } from "../overview-view";
import { PolicyView } from "../policy-view";
import { ProposalsView } from "../proposals-view";
import { SettingsView } from "../settings-view";
import { TreasuriesView } from "../treasuries-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

const { ada, ben, chloe, eve, guest } = PEOPLE;
afterEach(cleanup);
const titles = () => screen.getAllByRole("link").map((l) => l.querySelector("p span")?.textContent);

describe("ProposalsView", () => {
  it("filters to what needs this member", async () => {
    startDemo({ as: ben });
    show(<ProposalsView />);
    await screen.findByText("Extra servers for load testing");
    await userEvent.setup().click(screen.getByRole("radio", { name: "Needs you (4)" }));
    // Not the one he approved and can't pay, nor the ones that wait for time or money.
    expect(titles().filter(Boolean).sort()).toEqual([
      "Add Farah Idris as an approver",
      "Contractor payout, milestone 3",
      "Extra servers for load testing",
      "Team day catering",
    ]);
  });

  it("finds a proposal by what it does, not only by its title", async () => {
    startDemo({ as: null });
    show(<ProposalsView />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "All" }));
    await user.type(screen.getByPlaceholderText(/Search/), "4,500 usdc");
    expect(titles().filter(Boolean)).toEqual(["Security audit deposit"]);
  });
});

describe("OverviewView", () => {
  it("shows the balance, budgets and what is waiting for this member", async () => {
    const { gateway } = startDemo({ as: ada });
    show(<OverviewView />);
    expect(await screen.findByRole("heading", { level: 1, name: "Nebula Labs Treasury" })).toBeInTheDocument();
    const { budgets } = await gateway.getTreasury(NEBULA);
    expect(screen.getAllByRole("meter")).toHaveLength(budgets.length);
    const row = await screen.findByRole("link", { name: /Brand refresh, final milestone/ });
    expect(row).toHaveTextContent("Needs you");
  });

  it("deposits through the contract, so it shows in the history", async () => {
    const { gateway, records } = startDemo({ as: guest });
    const balance = async () => (await gateway.getTreasury(NEBULA)).assets[0].balance!;
    const before = await balance();
    show(<OverviewView />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Deposit" }));
    await user.type(screen.getByLabelText("Amount"), "25");
    await user.click(screen.getByRole("button", { name: "Review" }));
    expect(await signDialog("Sign and deposit")).toContain("25 USDC");
    expect((await balance()) - before).toBe(25_0000000n);
    expect((await records.getHistory(NEBULA)).entries[0].event).toMatchObject({
      type: "deposited",
      data: { from: guest.address, amount: 25_0000000n },
    });
  });
});

describe("MembersView", () => {
  it("shows each member's roles, and no way to change them alone", async () => {
    startDemo({ as: ada });
    show(<MembersView />);
    const rows = within(await screen.findByRole("list", { name: "Members" })).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows.find((r) => r.textContent!.includes("Ada Okafor"))).toHaveTextContent(/You.*Approver.*Executor/);
    expect(rows.find((r) => r.textContent!.includes("Eve Tanaka"))).toHaveTextContent("Guardian");
    expect(screen.queryByRole("button", { name: /^(add|remove|edit|change)/i })).not.toBeInTheDocument();
  });

  it("warns when losing one approver would block proposals", async () => {
    startDemo();
    show(<MembersView />);
    // The largest payments need all three approvers.
    expect(await screen.findByRole("note")).toHaveTextContent(/need 3 approvals, and there are 3 approvers/);
  });

  it("names an address for this browser only", async () => {
    startDemo();
    show(<MembersView />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Name Ben Lindqvist" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ben (board)");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Name Ben (board)" })).toBeInTheDocument();
  });
});

describe("PolicyView", () => {
  it("shows the contract's rules", async () => {
    startDemo();
    show(<PolicyView />);
    const value = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling;
    expect(await screen.findByText("Payments in USDC")).toBeInTheDocument();
    expect(value("Below 500 USDC")).toHaveTextContent("1 approval");
    expect(value("5,000 USDC or more")).toHaveTextContent("3 approvals");
    expect(value("Largest payment allowed")).toHaveTextContent("20,000 USDC");
    expect(
      screen.getAllByText("Waiting period", { selector: "dt" }).map((e) => e.nextElementSibling!.textContent),
    ).toEqual(["1 day, from 5,000 USDC", "1 day"]);
    expect(screen.getByText("Payments can only go to approved recipients.")).toBeInTheDocument();
  });
});

describe("TreasuriesView and JoinView", () => {
  it("lists the treasuries of the connected wallet", async () => {
    startDemo({ as: ben });
    show(<TreasuriesView />);
    expect(await screen.findByRole("link", { name: "Nebula Labs Treasury" })).toHaveAttribute("href", `/t/${NEBULA}`);
    expect(screen.getByRole("link", { name: "Orbit Grants Committee" })).toHaveAttribute("href", `/t/${ORBIT}`);
  });

  it("looks up a treasury and says whether you are a member", async () => {
    startDemo({ as: chloe });
    show(<JoinView />);
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox"), ORBIT);
    await user.click(screen.getByRole("button", { name: /Look up|Find|Search/ }));
    expect(await screen.findByText("Orbit Grants Committee")).toBeInTheDocument();
    expect(screen.getByText(/3 members · 65,500 USDC/)).toBeInTheDocument();
  });

  it("lets anyone look, also without a wallet", async () => {
    startDemo();
    show(<JoinView />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Use the address of Orbit Grants Committee" }));
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByRole("link", { name: "View read-only" })).toHaveAttribute("href", `/t/${ORBIT}`);
  });
});

describe("SettingsView", () => {
  it("lets a member rename the treasury, and nobody else", async () => {
    const { records } = startDemo({ as: eve });
    show(<SettingsView />);
    const user = userEvent.setup();
    const name = await screen.findByLabelText("Treasury name");
    await screen.findByText("Treasury address");
    await user.clear(name);
    await user.type(name, "Nebula");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(async () => expect((await records.getInfo(NEBULA)).name).toBe("Nebula"));
    cleanup();
    startDemo({ as: guest });
    show(<SettingsView />);
    expect(await screen.findByLabelText("Treasury name")).toBeDisabled();
  });
});

describe("TreasuryShell", () => {
  it("says on every page that payments are paused", async () => {
    const { gateway } = startDemo({ as: ada });
    show(<TreasuryShell>page</TreasuryShell>);
    await screen.findByText("page");
    expect(screen.queryByText("Payments are paused.")).not.toBeInTheDocument();
    cleanup();
    await (await gateway.pause(NEBULA, eve.address)).submit(async (x) => x);
    show(<TreasuryShell>page</TreasuryShell>);
    expect(await screen.findByText("Payments are paused.")).toBeInTheDocument();
  });

  it("tells a visitor they can only look", async () => {
    startDemo({ as: guest });
    show(<TreasuryShell>page</TreasuryShell>);
    expect(await screen.findByText(/You're not a member of this treasury/)).toBeInTheDocument();
  });

  it("says so when there is no treasury at the address", async () => {
    const missing = guest.address;
    startDemo({ treasuryId: missing });
    show(<TreasuryShell>page</TreasuryShell>);
    expect(await screen.findByText(/There is no StellarSafe treasury at/)).toBeInTheDocument();
  });
});
