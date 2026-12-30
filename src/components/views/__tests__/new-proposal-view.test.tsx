// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { choose, show, signDialog, startDemo } from "@/components/__tests__/harness";
import { session } from "@/components/__tests__/session";
import { metadataHash } from "@/lib/api/metadata";
import { PEOPLE, USDC, VENDORS } from "@/lib/demo/people";
import { NEBULA } from "@/lib/demo/seed";
import { NewProposalView } from "../new-proposal-view";

vi.mock("@/lib/wallet/wallet-provider", async () => (await import("@/components/__tests__/session")).walletModule);
vi.mock("next/navigation", async () => (await import("@/components/__tests__/session")).navigationModule);

afterEach(cleanup);
const review = () => screen.getByRole("button", { name: "Review" });

async function fill(amount: string, budget = /Marketing/) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Title"), "Spring poster");
  await user.type(screen.getByLabelText(/Description/), "Invoice 7");
  await choose("Recipient", /Pixelcraft Studio/);
  await user.type(screen.getByLabelText("Amount"), amount);
  await choose("Budget", budget);
}

describe("NewProposalView", () => {
  it("proposes a payment whose description is tied to it by its hash", async () => {
    const { gateway, records } = startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    await fill("600");
    expect(screen.getByText("2 approvals")).toBeInTheDocument();
    await userEvent.setup().click(review());
    const text = await signDialog("Sign and propose");
    expect(text).toContain("Pay 600 USDC to Pixelcraft Studio");
    expect(text).toContain(VENDORS.design.address);
    expect(text).toContain("It needs 2 approvals.");

    const [newest] = (await gateway.getProposals(NEBULA)).sort((a, b) => Number(b.proposal.id - a.proposal.id));
    const saved = { title: "Spring poster", description: "Invoice 7" };
    expect(newest.proposal).toMatchObject({
      proposer: PEOPLE.chloe.address,
      action: { type: "Payment", token: USDC, to: VENDORS.design.address, amount: 600_0000000n, department: 2 },
      metadataHash: metadataHash(saved),
    });
    expect(newest.proposal.expiresAt - newest.proposal.createdAt).toBe(14n * 86_400n);
    expect((await records.getTexts(NEBULA))[metadataHash(saved)]).toMatchObject(saved);
    expect(session.push).toHaveBeenCalledWith(`/t/${NEBULA}/proposals/${newest.proposal.id}`);
  });

  it("stops a payment the contract would refuse", async () => {
    startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    await fill("20000.01");
    expect(await screen.findByText("The limit is 20,000 USDC")).toBeInTheDocument();
    expect(review()).toBeDisabled();
  });

  it("allows a payment that has to wait for the budget, and says so", async () => {
    startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    await fill("4500", /Operations/);
    expect(await screen.findByText(/can't be paid until the budget starts again/)).toBeInTheDocument();
    expect(review()).toBeEnabled();
  });

  it("mentions the waiting period of a large payment", async () => {
    startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    await fill("5000", /Community grants/);
    expect(screen.getByText(/Then it waits/)).toHaveTextContent("Then it waits 1 day before it can be paid.");
  });

  it("points at what is missing instead of opening the dialog", async () => {
    startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Review" }));
    await waitFor(() => expect(screen.getByText("Give the payment a short title")).toBeInTheDocument());
    expect(screen.getByText("Choose the budget this payment comes from")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("only says members will see the description when they will", async () => {
    startDemo({ as: PEOPLE.chloe });
    show(<NewProposalView />);
    expect(await screen.findByText(/Members see this when they decide/)).toBeInTheDocument();
    cleanup();
    startDemo({ as: PEOPLE.chloe, records: { shared: false } });
    show(<NewProposalView />);
    expect(await screen.findByText(/stay in this browser/)).toBeInTheDocument();
    expect(screen.queryByText(/Members see this when they decide/)).not.toBeInTheDocument();
  });

  it("tells members without the proposer role that they can't propose", async () => {
    startDemo({ as: PEOPLE.ben });
    show(<NewProposalView />);
    expect(await screen.findByText(/You can't propose payments here/)).toBeInTheDocument();
    expect(review()).toBeDisabled();
  });
});
