/**
 * The contract release this app works with. Keep it in step with `contract.lock.json` in the
 * installed @stellarsafe/sdk version.
 */
export const CONTRACT_RELEASE = {
  tag: "v0.1.0-rc.1",
  /** SHA-256 of the treasury's Wasm, which is also its hash on chain. New treasuries are deployed from it. */
  wasmHash: "95d307ca25de958bf03f302049171025952556233483551ae9f209b7952a7e1f",
} as const;

/** The treasury the contracts repo deployed on testnet for everyone to look at (its docs/TESTNET.md). */
export const SHARED_TESTNET_TREASURY = "CDZOHWYXMD3MRVADMULV2AYZTTPEHWUGUHTB4QV7WPVQE6QEUQZ7NTG4";
