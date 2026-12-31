import { config, isDemo } from "@/lib/config";
import { SHARED_TESTNET_TREASURY } from "@/lib/contract/release";

interface Site {
  isDemo: boolean;
  network: string;
  demoUrl?: string;
  liveUrl?: string;
}

/**
 * Where visitors can try the app. Demo and live are separate builds, so on a public site each links
 * to the other one. A link is undefined when there is nothing to link to.
 */
export function siteLinks(site: Site): { demo?: string; testnetTreasury?: string } {
  const treasury = `/t/${SHARED_TESTNET_TREASURY}`;
  if (site.isDemo) {
    return { demo: "/connect", testnetTreasury: site.liveUrl && new URL(treasury, site.liveUrl).href };
  }
  return {
    demo: site.demoUrl && new URL("/connect", site.demoUrl).href,
    testnetTreasury: site.network === "testnet" ? treasury : undefined,
  };
}

export const SITE_LINKS = siteLinks({ ...config, isDemo });
