import { Keypair, StrKey, hash } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";

/** Valid but made-up addresses, so the demo looks and validates like the real thing. */
export function demoAccount(seed: string): string {
  return Keypair.fromRawEd25519Seed(hash(Buffer.from(`stellarsafe-demo:${seed}`))).publicKey();
}

export function demoContract(seed: string): string {
  return StrKey.encodeContract(hash(Buffer.from(`stellarsafe-demo-contract:${seed}`)));
}

export interface DemoPerson {
  key: string;
  name: string;
  title: string;
  address: string;
}

const person = (key: string, name: string, title: string): DemoPerson => ({
  key,
  name,
  title,
  address: demoAccount(key),
});

export const PEOPLE = {
  ada: person("ada", "Ada Okafor", "Treasurer"),
  ben: person("ben", "Ben Lindqvist", "Director"),
  chloe: person("chloe", "Chloé Martin", "Operations lead"),
  dev: person("dev", "Dev Raman", "Engineering lead"),
  eve: person("eve", "Eve Tanaka", "Board member"),
  guest: person("guest", "Guest", "Not a member, just looking"),
};

/** The identities a visitor can act as. What each may do comes from the treasury, not from here. */
export const DEMO_PEOPLE = Object.values(PEOPLE);

export const personByAddress = (address?: string | null) => DEMO_PEOPLE.find((p) => p.address === address);

export const VENDORS = {
  cloud: { address: demoAccount("vendor-nimbus"), label: "Nimbus Cloud" },
  audit: { address: demoAccount("vendor-ledgerline"), label: "Ledgerline Audit" },
  design: { address: demoAccount("vendor-pixelcraft"), label: "Pixelcraft Studio" },
  legal: { address: demoAccount("vendor-orbit-legal"), label: "Orbit Legal LLP" },
  payroll: { address: demoAccount("vendor-kite"), label: "Kite Payroll" },
  events: { address: demoAccount("vendor-assembly"), label: "Assembly Events" },
};

/** Someone the sample treasury is about to add as a member. */
export const NEWCOMER = { address: demoAccount("farah"), label: "Farah Idris" };

export const USDC = demoContract("usdc");
/** A second token, to try adding one. */
export const EURC = demoContract("eurc");
export const DEMO_TOKENS: Record<string, { symbol: string; decimals: number }> = {
  [USDC]: { symbol: "USDC", decimals: 7 },
  [EURC]: { symbol: "EURC", decimals: 7 },
};
