import { Asset } from "@stellar/stellar-sdk";
import { isDemo } from "@/lib/config";
import { DEMO_TOKENS } from "@/lib/demo/people";
import { network } from "@/lib/stellar/network";

/** Circle's test USDC. */
const TESTNET_USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

export const liveTokens = ({ name, passphrase }: Pick<typeof network, "name" | "passphrase">) => [
  ...(name === "testnet" ? [{ symbol: "USDC", id: TESTNET_USDC.contractId(passphrase) }] : []),
  { symbol: "XLM", id: Asset.native().contractId(passphrase) },
];

/** Tokens to offer by name, so nobody has to find a contract address. Decimals are still read from the token. */
export const KNOWN_TOKENS: { symbol: string; id: string }[] = isDemo
  ? Object.entries(DEMO_TOKENS).map(([id, { symbol }]) => ({ id, symbol }))
  : liveTokens(network);
