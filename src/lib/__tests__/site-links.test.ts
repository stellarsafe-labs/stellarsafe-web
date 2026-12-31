import { describe, expect, it } from "vitest";
import { SHARED_TESTNET_TREASURY as ID } from "@/lib/contract/release";
import { siteLinks } from "../site-links";

describe("siteLinks", () => {
  it("links the demo to the live site, if there is one", () => {
    const demo = { isDemo: true, network: "testnet" };
    expect(siteLinks(demo)).toEqual({ demo: "/connect", testnetTreasury: undefined });
    expect(siteLinks({ ...demo, liveUrl: "https://live.example/" })).toEqual({
      demo: "/connect",
      testnetTreasury: `https://live.example/t/${ID}`,
    });
  });

  it("links the live site to the demo, if there is one", () => {
    const live = { isDemo: false, network: "testnet" };
    expect(siteLinks(live)).toEqual({ demo: undefined, testnetTreasury: `/t/${ID}` });
    expect(siteLinks({ ...live, demoUrl: "https://demo.example" }).demo).toBe("https://demo.example/connect");
  });

  it("doesn't offer the testnet treasury on another network", () => {
    expect(siteLinks({ isDemo: false, network: "futurenet" }).testnetTreasury).toBeUndefined();
  });
});
