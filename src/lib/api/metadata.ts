import { hash } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";

export interface ProposalText {
  title: string;
  description: string;
  category?: string;
  externalUrl?: string;
}

/**
 * Hash that ties a description to a proposal on chain: SHA-256 over JSON with sorted keys, no
 * whitespace and absent fields left out. stellarsafe-api computes the same one. We always compute
 * it here too, so a wrong or tampered server can't make someone sign for a different text.
 */
export function metadataHash({ title, description, category, externalUrl }: ProposalText): string {
  // JSON.stringify leaves out undefined values and keeps this (alphabetical) order.
  const canonical = JSON.stringify({ category, description, externalUrl, title });
  return Buffer.from(hash(Buffer.from(canonical, "utf8"))).toString("hex");
}
