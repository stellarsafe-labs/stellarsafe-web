import type { StellarSafeClient } from "@stellarsafe/sdk";
import { READ_ONLY_SOURCE } from "@stellarsafe/sdk";
import { Account, BASE_FEE, Contract, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import type { TokenInfo } from "./gateway";

async function read(client: StellarSafeClient, id: string, method: string): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(READ_ONLY_SOURCE, "0"), {
    fee: BASE_FEE,
    networkPassphrase: client.networkPassphrase,
  })
    .addOperation(new Contract(id).call(method))
    .setTimeout(30)
    .build();
  const sim = await client.rpc.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`Could not read ${method} of token ${id}`);
  return scValToNative(sim.result.retval);
}

/** Reads token names and decimals. They never change, so each is read once. */
export class TokenReader {
  private readonly known = new Map<string, Promise<TokenInfo>>();

  constructor(private readonly client: StellarSafeClient) {}

  get(id: string): Promise<TokenInfo> {
    const cached = this.known.get(id);
    if (cached) return cached;
    const info = this.load(id);
    this.known.set(id, info);
    return info;
  }

  private async load(id: string): Promise<TokenInfo> {
    try {
      const [symbol, decimals] = await Promise.all([
        read(this.client, id, "symbol"),
        read(this.client, id, "decimals"),
      ]);
      if (typeof symbol !== "string" || typeof decimals !== "number") throw new Error(`${id} is not a token`);
      return { id, details: { symbol: symbol === "native" ? "XLM" : symbol, decimals } };
    } catch {
      this.known.delete(id); // Try again next time: it may have been a network problem.
      return { id };
    }
  }
}
