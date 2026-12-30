// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { proposalId, show, signDialog, startDemo } from "@/components/__tests__/harness";
import { session } from "@/components/__tests__/session";
import { ProposalDetailView } from "@/components/views/proposal-detail-view";
import { PEOPLE } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import type { Backend } from "@/lib/treasury/backend";
import { PauseButton, PausedBanner } from "../pause";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

const { ada, ben, dev, eve } = PEOPLE;
const sign = async (xdr: string) => xdr;
const click = async (name: string) => userEvent.setup().click(await screen.findByRole("button", { name }));
const pause = async ({ gateway }: Backend) => (await gateway.pause(NEBULA, eve.address)).submit(sign);
const controls = (
  <>
    <PausedBanner treasuryId={NEBULA} />
    <PauseButton treasuryId={NEBULA} />
  </>
);
afterEach(cleanup);

describe("pausing", () => {
  it("lets a guardian stop all payments with one signature, after saying what that means", async () => {
    const { gateway } = startDemo({ as: eve });
    show(controls);
    await click("Pause payments");
    const text = await signDialog("Sign and pause");
    expect(text).toContain("No payment can go out, not even an approved one.");
    expect(text).toContain("Resuming takes a proposal with 2 approvals");
    expect((await gateway.getTreasury(NEBULA)).config.paused).toBe(true);
    expect(await screen.findByText(/Eve Tanaka paused them/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause payments" })).not.toBeInTheDocument();
  });

  it("is not offered to anyone else", async () => {
    const backend = startDemo({ as: ada });
    show(controls);
    await vi.waitFor(async () => expect((await backend.gateway.getTreasury(NEBULA)).members).toHaveLength(5));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("stops an approved payment, but members can still approve others", async () => {
    const backend = startDemo({ as: ada });
    await pause(backend);
    session.params.proposalId = await proposalId(backend, "Brand refresh, final milestone");
    show(<ProposalDetailView />);
    expect(await screen.findByText(/Payments are paused\. They resume once/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay now" })).not.toBeInTheDocument();
    cleanup();

    session.address = ben.address;
    session.params.proposalId = await proposalId(backend, "Extra servers for load testing");
    show(<ProposalDetailView />);
    await click("Approve");
    await signDialog("Sign approval");
  });
});

describe("resuming", () => {
  it("starts with a proposal, and then points everyone to it", async () => {
    const backend = startDemo({ as: dev });
    await pause(backend);
    show(controls);
    await click("Propose to resume");
    expect(screen.getByRole("dialog")).toHaveTextContent("from paused to running");
    await click("Review");
    await signDialog("Sign and propose");
    const [{ proposal }] = await backend.gateway.getProposals(NEBULA);
    expect(proposal.action).toEqual({ type: "Unpause" });
    expect((await backend.gateway.getTreasury(NEBULA)).config.paused).toBe(true);
    expect(await screen.findByRole("link", { name: "See the proposal to resume" })).toHaveAttribute(
      "href",
      `/t/${NEBULA}/proposals/${proposal.id}`,
    );
    expect(screen.queryByRole("button", { name: "Propose to resume" })).not.toBeInTheDocument();
  });

  it("can't be proposed by someone who isn't a proposer", async () => {
    await pause(startDemo({ as: eve }));
    show(controls);
    await screen.findByText(/Eve Tanaka paused them/);
    expect(screen.queryByRole("button", { name: "Propose to resume" })).not.toBeInTheDocument();
  });
});
