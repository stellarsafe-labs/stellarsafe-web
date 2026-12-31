import { SHARED_TESTNET_TREASURY } from "@/lib/contract/release";

export const SDK_READ_EXAMPLE = `import { StellarSafeClient } from "@stellarsafe/sdk";

const client = new StellarSafeClient({ network: "testnet" });

// The demo treasury of the StellarSafe project. Reading needs no account.
const treasury = await client.getTreasury("${SHARED_TESTNET_TREASURY}");

console.log(treasury.assets); // tokens it may spend, with their payment rules
console.log(treasury.recentProposals);`;

export const SDK_WRITE_EXAMPLE = `import { StellarSafeClient, parseAmount, type TransactionSigner } from "@stellarsafe/sdk";

export async function proposePayment(
  treasuryId: string, token: string, to: string, proposer: string, wallet: TransactionSigner,
) {
  const safe = new StellarSafeClient({ network: "testnet" }).treasury(treasuryId);

  // Throws a ContractError if the contract would refuse it.
  const tx = await safe.proposePayment({
    proposer, token, to,
    amount: parseAmount("750", 7),
    department: 1,
    ttl: 3 * 86_400, // open for 3 days
  });

  const { result: proposalId } = await tx.signAndSubmit(wallet);
  return proposalId;
}`;
