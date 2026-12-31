import { z } from "zod";

/**
 * Public runtime configuration. Everything here is inlined into the client
 * bundle at build time, so never put secrets in NEXT_PUBLIC_* variables.
 */
const schema = z.object({
  dataSource: z.enum(["demo", "live"]).default("demo"),
  network: z.enum(["testnet", "mainnet", "futurenet"]).default("testnet"),
  rpcUrl: z.url().optional(),
  horizonUrl: z.url().optional(),
  /** Optional in live mode: adds shared names, descriptions, full history and notifications. */
  apiUrl: z.url().optional(),
  /** On a public site: where the demo and the live build are, so that they can link to each other. */
  demoUrl: z.url().optional(),
  liveUrl: z.url().optional(),
  siteUrl: z.url().default("http://localhost:3000"),
  /** Optional endpoint that receives client error reports (JSON via sendBeacon). */
  errorReportUrl: z.url().optional(),
  release: z.string().optional(),
  /** Must be explicitly enabled before the UI will talk to mainnet. */
  allowMainnet: z.boolean().default(false),
});

const empty = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : undefined);

const parsed = schema.safeParse({
  dataSource: empty(process.env.NEXT_PUBLIC_DATA_SOURCE),
  network: empty(process.env.NEXT_PUBLIC_STELLAR_NETWORK),
  rpcUrl: empty(process.env.NEXT_PUBLIC_SOROBAN_RPC_URL),
  horizonUrl: empty(process.env.NEXT_PUBLIC_HORIZON_URL),
  apiUrl: empty(process.env.NEXT_PUBLIC_API_URL),
  demoUrl: empty(process.env.NEXT_PUBLIC_DEMO_URL),
  liveUrl: empty(process.env.NEXT_PUBLIC_LIVE_URL),
  siteUrl: empty(process.env.NEXT_PUBLIC_SITE_URL),
  errorReportUrl: empty(process.env.NEXT_PUBLIC_ERROR_REPORT_URL),
  release: empty(process.env.NEXT_PUBLIC_RELEASE),
  allowMainnet: process.env.NEXT_PUBLIC_ALLOW_MAINNET === "true",
});

if (!parsed.success) {
  throw new Error(`Invalid StellarSafe environment configuration:\n${z.prettifyError(parsed.error)}`);
}

const cfg = parsed.data;

if (cfg.network === "mainnet" && !cfg.allowMainnet) {
  throw new Error(
    "Refusing to start against mainnet. StellarSafe contracts have not been audited. " +
      "Set NEXT_PUBLIC_ALLOW_MAINNET=true only after an independent security review.",
  );
}

export const config = cfg;
export const isDemo = cfg.dataSource === "demo";
export type NetworkName = typeof cfg.network;
