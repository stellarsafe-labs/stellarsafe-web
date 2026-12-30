import { z } from "zod";
import { config } from "@/lib/config";
import { type ProposalText, metadataHash } from "./metadata";
import { type ApiSession, getSession, setSession } from "./session";

/**
 * Typed client for stellarsafe-api: names, descriptions, history and notifications.
 *
 * Nothing here may decide whether money can move. Lists the contract can't provide (budgets,
 * allowed recipients) are only used to know what to ask the chain about.
 *
 * Every response is checked, so an API change fails loudly here instead of rendering garbage.
 * Unknown extra fields are ignored. `__tests__/client.test.ts` checks these schemas against the
 * API's published OpenAPI spec.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** The API's error code, such as `NOT_FOUND`. */
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const integerString = z
  .string()
  .regex(/^-?\d+$/)
  .transform(BigInt);
const date = z.string().transform((v, ctx) => {
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) ctx.addIssue({ code: "custom", message: "invalid date" });
  return ms;
});

const treasury = z.object({
  id: z.string(),
  name: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(["pending", "active"]),
  /** Parts of the state the indexer may not fully know, such as `budgets` or `recipients`. */
  unknownState: z.array(z.string()),
  memberCount: z.number(),
  pendingProposalCount: z.number(),
  initializedAt: date.nullable(),
  indexing: z.object({ lastIndexedLedger: z.number(), historyComplete: z.boolean() }),
});
export type ApiTreasury = z.infer<typeof treasury>;

const recipients = z.object({
  items: z.array(z.object({ address: z.string(), label: z.string().nullable() })),
  complete: z.boolean(),
});
const budgets = z.object({
  items: z.array(z.object({ department: z.number(), token: z.string() })),
  complete: z.boolean(),
});

const text = z.object({
  title: z.string(),
  description: z.string(),
  category: z.string().nullable(),
  externalUrl: z.string().nullable(),
});
const proposal = z.object({
  id: integerString,
  metadataHash: z.string().nullable(),
  metadata: text.nullable(),
  executed: z.object({ txHash: z.string().nullable() }).nullable(),
});

const activity = z.object({
  id: z.string(),
  source: z.enum(["chain", "api"]),
  type: z.string(),
  actor: z.string().nullable(),
  proposalId: integerString.nullable(),
  ledger: z.number().nullable(),
  txHash: z.string().nullable(),
  data: z.unknown(),
  occurredAt: date,
});
export type ApiActivity = z.infer<typeof activity>;

const subscription = z.object({
  id: z.string(),
  channel: z.enum(["webhook", "email"]),
  url: z.string().nullable(),
  email: z.string().nullable(),
  verified: z.boolean(),
  treasuryId: z.string().nullable(),
  eventTypes: z.array(z.string()),
  enabled: z.boolean(),
  disabledReason: z.string().nullable(),
});
export type ApiSubscription = z.infer<typeof subscription>;
export interface NewSubscription {
  channel: "webhook" | "email";
  url?: string;
  email?: string;
  treasuryId: string;
  eventTypes: string[];
}

const challenge = z.object({
  challengeId: z.string(),
  message: z.string().optional(),
  transaction: z.string().optional(),
  networkPassphrase: z.string(),
});
const tokens = z.object({
  account: z.string(),
  accessToken: z.string(),
  expiresIn: z.number(),
  refreshToken: z.string(),
  refreshExpiresIn: z.number(),
});

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const page = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  auth?: boolean;
}

async function request<T extends z.ZodType>(
  path: string,
  schema: T,
  { method = "GET", query = {}, body, auth }: RequestOptions = {},
): Promise<z.output<T>> {
  if (!config.apiUrl) throw new ApiError(0, "This deployment has no StellarSafe API configured.");
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value));
  const url = `${config.apiUrl.replace(/\/$/, "")}${path}${params.size ? `?${params}` : ""}`;

  const headers = new Headers({ Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (auth) headers.set("Authorization", `Bearer ${(await freshSession()).accessToken}`);

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Could not reach the StellarSafe API. Check your connection.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && auth) setSession(null);
    const parsed = errorBody.safeParse(json);
    throw parsed.success
      ? new ApiError(res.status, parsed.data.error.message, parsed.data.error.code)
      : new ApiError(res.status, res.statusText || "Request failed");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(500, `Unexpected API response for ${path}: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/** Follow `nextCursor` until the end, or until `max` items. */
async function all<T extends z.ZodType>(
  path: string,
  item: T,
  max: number,
  query: RequestOptions["query"] = {},
): Promise<z.output<T>[]> {
  const items: z.output<T>[] = [];
  let cursor: string | undefined;
  do {
    const res = await request(path, page(item), { query: { ...query, limit: 100, cursor } });
    items.push(...(res.items as z.output<T>[]));
    cursor = res.nextCursor ?? undefined;
  } while (cursor && items.length < max);
  return items;
}

/* ---- sessions ---- */

function saveTokens(t: z.infer<typeof tokens>): ApiSession {
  const now = Date.now();
  const session = {
    address: t.account,
    accessToken: t.accessToken,
    expiresAt: now + t.expiresIn * 1000,
    refreshToken: t.refreshToken,
    refreshExpiresAt: now + t.refreshExpiresIn * 1000,
  };
  setSession(session);
  return session;
}

/** Refresh tokens work once, so concurrent requests must share one refresh. */
let refreshing: Promise<ApiSession> | null = null;

async function freshSession(): Promise<ApiSession> {
  const session = getSession();
  if (!session) throw new ApiError(401, "Sign in with your wallet to continue.");
  // Renew a little early, so the token doesn't expire on the way.
  if (session.expiresAt - 10_000 > Date.now()) return session;
  refreshing ??= request("/auth/refresh", tokens, {
    method: "POST",
    body: { refreshToken: session.refreshToken },
  })
    .then(saveTokens)
    .catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 401) setSession(null);
      throw e;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

/** What a wallet must offer to sign in. Wallets without `signMessage` sign a SEP-10 transaction instead. */
export interface SignInWallet {
  signMessage?(message: string, opts: { address: string; networkPassphrase: string }): Promise<string>;
  signTransaction(xdr: string, opts: { address: string; networkPassphrase: string }): Promise<string>;
}

export async function signIn(address: string, wallet: SignInWallet, networkPassphrase: string): Promise<ApiSession> {
  const mode = wallet.signMessage ? "message" : "transaction";
  const c = await request("/auth/challenge", challenge, { method: "POST", body: { account: address, mode } });
  if (c.networkPassphrase !== networkPassphrase) {
    throw new ApiError(0, "The StellarSafe API is on a different Stellar network than this app.");
  }
  const opts = { address, networkPassphrase };
  let proof: { signature: string } | { signedTransaction: string };
  if (wallet.signMessage && c.message !== undefined) {
    proof = { signature: await wallet.signMessage(c.message, opts) };
  } else if (c.transaction !== undefined) {
    proof = { signedTransaction: await wallet.signTransaction(c.transaction, opts) };
  } else {
    throw new ApiError(500, "The StellarSafe API did not return a sign-in challenge.");
  }
  const session = await request("/auth/verify", tokens, {
    method: "POST",
    body: { challengeId: c.challengeId, ...proof },
  });
  return saveTokens(session);
}

/* ---- endpoints ---- */

export const api = {
  listTreasuries: (member: string) => all("/treasuries", treasury, 500, { member }),
  getTreasury: (id: string) => request(`/treasuries/${id}`, treasury),
  /** Ask the API to index a deployed treasury. `startLedger` must not be after its deployment. */
  registerTreasury: (body: { contractId: string; startLedger?: number; name?: string; description?: string }) =>
    request("/treasuries", treasury, { method: "POST", body, auth: true }),
  updateTreasury: (id: string, body: { name?: string | null; description?: string | null }) =>
    request(`/treasuries/${id}`, treasury, { method: "PATCH", body, auth: true }),
  listRecipients: (id: string) => request(`/treasuries/${id}/recipients`, recipients),
  listBudgets: (id: string) => request(`/treasuries/${id}/budgets`, budgets),
  listProposals: (id: string) => all(`/treasuries/${id}/proposals`, proposal, 1000),
  listActivity: (id: string, max = 500) => all(`/treasuries/${id}/activity`, activity, max),

  /** Store a description and return the hash to put in the proposal. */
  async saveProposalText(treasuryId: string, body: ProposalText): Promise<string> {
    const saved = await request(`/treasuries/${treasuryId}/proposal-metadata`, z.object({ metadataHash: z.string() }), {
      method: "POST",
      body,
      auth: true,
    });
    const expected = metadataHash(body);
    if (saved.metadataHash !== expected) {
      throw new ApiError(500, "The API returned a hash for a different description. Nothing was signed.");
    }
    return expected;
  },

  listSubscriptions: async () =>
    (await request("/notifications/preferences", z.object({ items: z.array(subscription) }), { auth: true })).items,
  createSubscription: (body: NewSubscription) =>
    request("/notifications/preferences", subscription.extend({ secret: z.string().optional() }), {
      method: "POST",
      body,
      auth: true,
    }),
  updateSubscription: (id: string, body: { eventTypes?: string[]; enabled?: boolean }) =>
    request(`/notifications/preferences/${id}`, subscription, { method: "PATCH", body, auth: true }),
  deleteSubscription: (id: string) =>
    request(`/notifications/preferences/${id}`, z.unknown(), { method: "DELETE", auth: true }),
};
