import { ContractErrorCode, EVENT_TYPES } from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import * as spec from "../contract-spec";

describe("contract interface page", () => {
  it("documents the same contract the app talks to", () => {
    expect(Object.fromEntries(spec.errors.map((e) => [e.name, e.code]))).toEqual(
      Object.fromEntries(Object.entries(ContractErrorCode).filter(([name]) => Number.isNaN(Number(name)))),
    );
    expect(spec.events.map((e) => e.name).sort()).toEqual([...EVENT_TYPES].sort());
  });

  it("lists every function once, as reading or writing", () => {
    const reads = spec.functionNames.filter((n) => n !== "__constructor" && !spec.WRITES.includes(n));
    expect(spec.functionNames).toEqual(expect.arrayContaining(spec.WRITES));
    // A new function that writes would show up here.
    const writes = reads.filter(
      (n) => !/^(get_|is_|proposal_count$|contract_version$|storage_version$|independent_executor$)/.test(n),
    );
    expect(writes).toEqual([]);
  });

  it("writes signatures the way the contract declares them", () => {
    expect(spec.writesText).toContain("approve(approver: Address, id: u64) -> Result<u32, Error>");
    expect(spec.writesText).toContain("  metadata_hash: Option<BytesN<32>>,");
    expect(spec.readsText).toContain("get_members() -> Map<Address, u32>");
    expect(spec.typesText).toContain("  SetBudget(u32, Address, Budget),");
    expect(spec.typesText).toContain("  Unpause,");
    expect(spec.typesText).not.toContain("undefined");
  });

  it("breaks comments into lines instead of showing the escape", () => {
    expect(spec.writesText).toContain(
      "/// currently count. Re-approving after a config change refreshes a stale\n/// approval.",
    );
    const text = [
      spec.constructorText,
      spec.writesText,
      spec.readsText,
      spec.typesText,
      ...spec.errors.map((e) => e.doc),
    ];
    expect(text.join()).not.toContain("\\n");
  });
});
