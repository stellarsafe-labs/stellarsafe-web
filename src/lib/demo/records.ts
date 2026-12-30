import type { Address } from "@stellarsafe/sdk";
import { type ProposalText, metadataHash } from "@/lib/api/metadata";
import { TreasuryNotFoundError } from "@/lib/contract/gateway";
import type { TreasuryInfo, TreasuryRecords } from "@/lib/treasury/records";
import type { DemoStore } from "./store";

/** Names, descriptions and history of the demo treasuries. */
export class DemoRecords implements TreasuryRecords {
  readonly shared = true;

  constructor(private readonly store: DemoStore) {}

  async listTreasuries(member: Address) {
    return Object.values(this.store.read().treasuries)
      .filter((t) => t.state.members.some((m) => m.address === member))
      .map((t) => t.state.id);
  }

  async getInfo(id: Address) {
    return structuredClone(this.find(id).info);
  }

  async saveInfo(id: Address, info: TreasuryInfo) {
    this.find(id).info = { ...info };
    this.store.save();
  }

  async getTexts(id: Address) {
    return structuredClone(this.find(id).texts);
  }

  async saveText(id: Address, text: ProposalText) {
    const hash = metadataHash(text);
    this.find(id).texts[hash] = { ...text };
    this.store.save();
    return hash;
  }

  async getHistory(id: Address) {
    return { entries: structuredClone(this.find(id).history), complete: true };
  }

  private find(id: Address) {
    const treasury = this.store.read().treasuries[id];
    if (!treasury) throw new TreasuryNotFoundError(id);
    return treasury;
  }
}
