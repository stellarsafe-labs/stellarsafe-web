import { type NetworkName, StellarSafeClient } from "@stellarsafe/sdk";
import { api } from "@/lib/api/client";
import { config, isDemo } from "@/lib/config";
import type { TreasuryGateway } from "@/lib/contract/gateway";
import { LiveGateway } from "@/lib/contract/live-gateway";
import { TokenReader } from "@/lib/contract/tokens";
import { DemoGateway } from "@/lib/demo/gateway";
import { DemoRecords } from "@/lib/demo/records";
import { seedDemo } from "@/lib/demo/seed";
import { DemoStore } from "@/lib/demo/store";
import { network } from "@/lib/stellar/network";
import { LiveRecords } from "./live-records";
import type { TreasuryRecords } from "./records";

export interface Backend {
  gateway: TreasuryGateway;
  records: TreasuryRecords;
  /** Only in demo mode. */
  demo?: DemoStore;
}

const browserStorage = () => (typeof window === "undefined" ? undefined : window.localStorage);

export function demoBackend(store = new DemoStore(seedDemo, browserStorage())): Backend {
  return { gateway: new DemoGateway(store), records: new DemoRecords(store), demo: store };
}

function liveBackend(): Backend {
  const client = new StellarSafeClient({
    network: network.name as NetworkName,
    rpcUrl: network.rpcUrl,
    networkPassphrase: network.passphrase,
  });
  const hasApi = config.apiUrl !== undefined;
  const listEntries = async (id: string) => {
    const [budgets, recipients] = await Promise.all([api.listBudgets(id), api.listRecipients(id)]);
    return {
      budgets: budgets.items,
      recipients: recipients.items.map((r) => r.address),
      complete: budgets.complete && recipients.complete,
    };
  };
  return {
    gateway: new LiveGateway({
      client,
      tokens: new TokenReader(client),
      listEntries: hasApi ? listEntries : undefined,
    }),
    records: new LiveRecords(client, hasApi, browserStorage()),
  };
}

let backend: Backend | undefined;

/** Where the app reads and writes: the real contract, or the demo. Set by NEXT_PUBLIC_DATA_SOURCE. */
export function getBackend(): Backend {
  return (backend ??= isDemo ? demoBackend() : liveBackend());
}

/** For tests. */
export function setBackend(next: Backend | undefined) {
  backend = next;
}
