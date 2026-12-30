import { DEMO_PEOPLE } from "@/lib/demo/people";
import type { WalletAdapter } from "./types";
import { WalletError } from "./types";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Acts as one of the demo's people. It "signs" the demo's own envelopes and can never sign a real transaction. */
export const demoAdapter: WalletAdapter = {
  id: "demo",
  name: "Demo wallet",
  description: "Try StellarSafe as one of the sample people. No real funds.",

  isAvailable: async () => true,

  async connect(hint) {
    const person = DEMO_PEOPLE.find((p) => p.key === hint || p.address === hint) ?? DEMO_PEOPLE[0];
    await delay(250);
    return person.address;
  },

  getAddress: async () => null,

  async signTransaction(xdr, { address }) {
    if (!DEMO_PEOPLE.some((p) => p.address === address)) {
      throw new WalletError("The demo wallet can only act as the sample people.");
    }
    await delay(500);
    return xdr;
  },
};
