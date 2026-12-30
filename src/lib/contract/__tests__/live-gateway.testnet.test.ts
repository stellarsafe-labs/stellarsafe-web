/**
 * Reads the shared testnet treasury through the live gateway. Nothing is signed or sent.
 *   STELLARSAFE_TESTNET=1 npm test -- testnet
 */
import { type InitConfig, ROLE_BITS, StellarSafeClient, hasRole, isContractError } from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import { LiveGateway } from "../live-gateway";
import { SHARED_TESTNET_TREASURY as TREASURY } from "../release";
import { TokenReader } from "../tokens";

describe.skipIf(!process.env.STELLARSAFE_TESTNET)("shared testnet treasury", { timeout: 60_000 }, () => {
  const client = new StellarSafeClient({ network: "testnet" });
  const gateway = new LiveGateway({ client, tokens: new TokenReader(client) });

  it("shows the treasury, finding its budgets without an indexer", async () => {
    const view = await gateway.getTreasury(TREASURY);
    expect(view.members.length).toBeGreaterThan(0);
    expect(view.assets[0].info.details).toEqual({ symbol: "SSUSD", decimals: 7 });
    expect(view.assets[0].balance).toBeGreaterThan(0n);
    expect(view.budgets.map((b) => b.department)).toEqual([1, 2]);
    for (const b of view.budgets) expect(b.remaining).toBe(b.limit > b.spent ? b.limit - b.spent : 0n);
    expect(view.recipients).toHaveLength(2);
    expect(view.listsComplete).toBe(false);
    expect(view.ledgerTime).toBeGreaterThan(1_798_000_000n);
  });

  it("lists every proposal, newest first", async () => {
    const list = await gateway.getProposals(TREASURY);
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(list.at(-1)!.proposal.id).toBe(0n);
    expect(list.at(-1)!.proposal.action.type).toBe("Payment");
  });

  it("simulates a payment proposal and a deployment without a signature", async () => {
    const { members, assets, recipients } = await gateway.getTreasury(TREASURY);
    const member = members.find((m) => hasRole(m.roles, "Proposer") && hasRole(m.roles, "Executor"))!.address;
    const payment = { type: "Payment", token: assets[0].token, department: 1, amount: 1n } as const;

    const ok = await gateway.propose(TREASURY, {
      proposer: member,
      action: { ...payment, to: recipients[0] },
      ttl: 3600n,
    });
    expect(ok.result).toBeGreaterThanOrEqual(10n);
    expect(ok.fee).toBeGreaterThan(0n);

    const rejected = gateway.propose(TREASURY, {
      proposer: member,
      action: { ...payment, to: member },
      ttl: 3600n,
    });
    await expect(rejected).rejects.toSatisfy((e) => isContractError(e, "RecipientNotAllowed"));

    const init: InitConfig = {
      members: [{ address: member, roles: ROLE_BITS.Proposer | ROLE_BITS.Approver | ROLE_BITS.Executor }],
      governanceThreshold: 1,
      governanceDelay: 60n,
      maxProposalTtl: 86_400n,
      allowlistEnabled: true,
      allowlist: [],
      assetPolicies: [],
      budgets: [],
    };
    expect((await gateway.deploy(member, init)).result).toMatch(/^C[A-Z2-7]{55}$/);
  });
});
