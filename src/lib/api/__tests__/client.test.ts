import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, signIn } from "../client";
import { metadataHash } from "../metadata";
import { type ApiSession, getSession, setSession } from "../session";
import spec from "./api-spec.json";

interface Schema {
  $ref?: string;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  anyOf?: Schema[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  description?: string;
}
type Endpoint = { query: string[]; body: Schema | null; status: number; response: Schema | null };
const endpoints = spec.endpoints as unknown as Record<string, Endpoint>;
const schemas = spec.schemas as unknown as Record<string, Schema>;

const resolve = (s: Schema): Schema => (s.$ref ? schemas[s.$ref.split("/").at(-1)!] : s);

/** A value the API could send. `nulls` picks null wherever the spec allows it. */
function sample(schema: Schema, nulls: boolean, key = ""): unknown {
  const s = resolve(schema);
  const types = [s.type ?? []].flat();
  const nullable = types.includes("null") || s.anyOf?.some((o) => resolve(o).type === "null");
  if (nulls && nullable) return null;
  if (s.const !== undefined) return s.const;
  if (s.enum) return s.enum.find((v) => v !== null);
  if (s.anyOf)
    return sample(
      s.anyOf.find((o) => resolve(o).type !== "null")!,
      nulls,
      key,
    );
  if (types.includes("object")) {
    return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, sample(v, nulls, k)]));
  }
  if (types.includes("array")) return [sample(s.items!, nulls, key)];
  if (types.includes("integer") || types.includes("number")) return 7;
  if (types.includes("boolean")) return true;
  if (types.includes("string")) {
    if (/At$/.test(key)) return "2026-12-29T11:48:40.000Z";
    return key === "proposalId" || /decimal string/.test(s.description ?? "") ? "7" : "text";
  }
  return {};
}

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const later = (ms = 3_600_000) => Date.now() + ms;
const session = (change: Partial<ApiSession> = {}): ApiSession => ({
  address: "GABC",
  accessToken: "access",
  expiresAt: later(),
  refreshToken: "refresh",
  refreshExpiresAt: later(),
  ...change,
});

/** Answer like the API's spec says, and check that each request is one the spec allows. */
function serveSpec(nulls: boolean, override: Record<string, unknown> = {}) {
  const seen: string[] = [];
  fetchMock.mockImplementation(async (raw, init) => {
    const url = new URL(raw);
    const path = url.pathname
      .replace(/^\/treasuries\/[^/]+/, "/treasuries/{id}")
      .replace(/^(\/notifications\/preferences)\/.+/, "$1/{id}");
    const name = `${init.method} ${path}`;
    const endpoint = endpoints[name];
    if (!endpoint) throw new Error(`${name} is not in the API spec`);
    seen.push(name);
    for (const key of url.searchParams.keys()) expect(endpoint.query, name).toContain(key);
    if (init.body) {
      const body = JSON.parse(init.body as string) as Record<string, unknown>;
      const allowed = resolve(endpoint.body!);
      for (const key of Object.keys(body)) expect(Object.keys(allowed.properties!), name).toContain(key);
      for (const key of allowed.required ?? []) expect(Object.keys(body), name).toContain(key);
    } else {
      expect(endpoint.body, `${name} needs a body`).toBeNull();
    }
    const body = endpoint.response && (sample(endpoint.response, nulls) as Record<string, unknown>);
    // One page is enough: a cursor in every sample would never end.
    if (body && "nextCursor" in body) body.nextCursor = null;
    return json(body && { ...body, ...override }, endpoint.status);
  });
  return seen;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  setSession(null);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const TEXT = { title: "Invoice 12", description: "Sound system" };

describe(spec.source, () => {
  it.each([false, true])("every call matches the spec (nullable fields null: %s)", async (nulls) => {
    setSession(session());
    const seen = serveSpec(nulls, { metadataHash: metadataHash(TEXT) });
    await api.listTreasuries("GABC");
    await api.getTreasury("C1");
    await api.registerTreasury({ contractId: "C1", startLedger: 5, name: "Church", description: "" });
    await api.updateTreasury("C1", { name: null });
    await api.listRecipients("C1");
    await api.listBudgets("C1");
    await api.listProposals("C1");
    await api.listActivity("C1");
    await api.saveProposalText("C1", TEXT);
    await api.listSubscriptions();
    await api.createSubscription({
      channel: "email",
      email: "a@example.org",
      treasuryId: "C1",
      eventTypes: ["proposal.ready"],
    });
    await api.updateSubscription("s1", { enabled: false });
    await api.deleteSubscription("s1");
    const signInCalls = ["POST /auth/challenge", "POST /auth/verify", "POST /auth/refresh"];
    expect([...seen, ...signInCalls].sort()).toEqual(Object.keys(endpoints).sort());
  });

  it("signs in and refreshes as the spec describes", async () => {
    const seen = serveSpec(false);
    await signIn("GABC", { signMessage: async () => "sig", signTransaction: vi.fn() }, "text");
    setSession(session({ expiresAt: Date.now() }));
    await api.listSubscriptions();
    expect(seen).toEqual([
      "POST /auth/challenge",
      "POST /auth/verify",
      "POST /auth/refresh",
      "GET /notifications/preferences",
    ]);
  });
});

const challenge = { challengeId: "c1", networkPassphrase: "Test Net", message: "hello", transaction: "XDR" };
const tokens = (n: number) => ({
  account: "GABC",
  accessToken: `access-${n}`,
  expiresIn: 900,
  refreshToken: `refresh-${n}`,
  refreshExpiresIn: 86_400,
});

describe("signing in", () => {
  it("signs the message with wallets that can, and the transaction with the others", async () => {
    const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body as string) as unknown);
    const signTransaction = vi.fn(async () => "SIGNED");
    fetchMock.mockImplementation(async (url) => json(url.endsWith("/challenge") ? challenge : tokens(1)));

    await signIn("GABC", { signMessage: async (m) => `signed ${m}`, signTransaction }, "Test Net");
    expect(bodies()).toEqual([
      { account: "GABC", mode: "message" },
      { challengeId: "c1", signature: "signed hello" },
    ]);
    expect(signTransaction).not.toHaveBeenCalled();
    expect(getSession("GABC")?.accessToken).toBe("access-1");

    fetchMock.mockClear();
    await signIn("GABC", { signTransaction }, "Test Net");
    expect(bodies()).toEqual([
      { account: "GABC", mode: "transaction" },
      { challengeId: "c1", signedTransaction: "SIGNED" },
    ]);
  });

  it("asks for no signature when the API is on another network", async () => {
    const signMessage = vi.fn();
    fetchMock.mockResolvedValue(json(challenge));
    await expect(signIn("GABC", { signMessage, signTransaction: vi.fn() }, "Public Net")).rejects.toThrow(
      /different Stellar network/,
    );
    expect(signMessage).not.toHaveBeenCalled();
  });
});

describe("sessions", () => {
  it("are required for private calls", async () => {
    await expect(api.listSubscriptions()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("are refreshed once, even by concurrent calls, because refresh tokens are single-use", async () => {
    setSession(session({ expiresAt: Date.now() }));
    fetchMock.mockImplementation(async (url) => json(url.endsWith("/refresh") ? tokens(2) : { items: [] }));
    await Promise.all([api.listSubscriptions(), api.listSubscriptions()]);
    const calls = fetchMock.mock.calls.map(([url]) => new URL(url).pathname);
    expect(calls.filter((p) => p === "/auth/refresh")).toHaveLength(1);
    const sent = fetchMock.mock.calls.slice(1).map(([, init]) => new Headers(init.headers).get("Authorization"));
    expect(sent).toEqual(["Bearer access-2", "Bearer access-2"]);
  });

  it("end when the API rejects them", async () => {
    setSession(session());
    fetchMock.mockResolvedValue(json({ error: { code: "UNAUTHORIZED", message: "Session revoked" } }, 401));
    await expect(api.listSubscriptions()).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "Session revoked" });
    expect(getSession()).toBeNull();
  });

  it("do not apply to another address or after they expire", () => {
    setSession(session());
    expect(getSession("GXYZ")).toBeNull();
    setSession(session({ refreshExpiresAt: Date.now() }));
    expect(getSession()).toBeNull();
  });
});

describe("responses", () => {
  it("are followed page by page", async () => {
    const item = sample({ $ref: "Treasury" }, false) as object;
    fetchMock
      .mockResolvedValueOnce(json({ items: [item], nextCursor: "next" }))
      .mockResolvedValueOnce(json({ items: [item], nextCursor: null }));
    expect(await api.listTreasuries("GABC")).toHaveLength(2);
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get("cursor")).toBe("next");
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get("member")).toBe("GABC");
  });

  it("are rejected when malformed", async () => {
    fetchMock.mockResolvedValue(json({ id: "C1", name: 5 }));
    await expect(api.getTreasury("C1")).rejects.toThrow(/Unexpected API response/);
  });

  it("report network failures clearly", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api.getTreasury("C1")).rejects.toBeInstanceOf(ApiError);
    await expect(api.getTreasury("C1")).rejects.toMatchObject({ status: 0 });
  });
});

describe("proposal descriptions", () => {
  it("hash the way stellarsafe-api does", () => {
    // Computed with: printf '%s' '{"description":"Sound system","title":"Invoice 12"}' | sha256sum
    expect(metadataHash(TEXT)).toBe("2199ea129f8b407b66fc532212817dcfb7aefdc5f02b2d9fe262a18c3e25bd75");
    // Computed with: printf '%s' '{"category":"music","description":"","externalUrl":"https://e.org/é","title":"T"}' | sha256sum
    expect(metadataHash({ title: "T", description: "", category: "music", externalUrl: "https://e.org/é" })).toBe(
      "c549048198c28707c9cc166e5be143eaa80e4bc9cf206e43bf3d383e0d2336ef",
    );
  });

  it("are refused when the API answers with the hash of another text", async () => {
    setSession(session());
    fetchMock.mockResolvedValue(json({ metadataHash: "00".repeat(32) }, 201));
    await expect(api.saveProposalText("C1", TEXT)).rejects.toThrow(/different description/);
  });
});
