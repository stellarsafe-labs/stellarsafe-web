import { Buffer } from "buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { freighterAdapter } from "../freighter";

const signMessage = vi.hoisted(() => vi.fn());
vi.mock("@stellar/freighter-api", () => ({ signMessage }));

const sign = () => freighterAdapter.signMessage!("hello", { address: "GABC", networkPassphrase: "Test Net" });

describe("Freighter message signing", () => {
  beforeEach(() => signMessage.mockReset());

  it("returns base64 from both old and new versions", async () => {
    signMessage.mockResolvedValueOnce({ signedMessage: "c2ln", signerAddress: "GABC" });
    expect(await sign()).toBe("c2ln");
    signMessage.mockResolvedValueOnce({ signedMessage: Buffer.from("sig"), signerAddress: "GABC" });
    expect(await sign()).toBe("c2ln");
  });

  it("refuses a signature from another account", async () => {
    signMessage.mockResolvedValueOnce({ signedMessage: "c2ln", signerAddress: "GXYZ" });
    await expect(sign()).rejects.toThrow(/different account/);
  });

  it("reports a rejection as one", async () => {
    signMessage.mockResolvedValueOnce({ signedMessage: null, signerAddress: "", error: { message: "User declined" } });
    await expect(sign()).rejects.toMatchObject({ code: "rejected" });
  });
});
