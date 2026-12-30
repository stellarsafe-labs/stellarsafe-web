import type { Address, Proposal } from "@stellarsafe/sdk";

/** Tokens that proposals mention, other than the ones in `known`. */
export function mentionedTokens(proposals: readonly Proposal[], known: readonly Address[]): Address[] {
  const tokens = proposals.flatMap(({ action }) => ("token" in action ? [action.token] : []));
  return [...new Set(tokens)].filter((t) => !known.includes(t));
}
