import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TxProvider } from "@/components/tx/tx-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { TreasuryGateway } from "@/lib/contract/gateway";
import { NEBULA, seedDemo } from "@/lib/demo/seed";
import { DemoStore } from "@/lib/demo/store";
import { type Backend, demoBackend, setBackend } from "@/lib/treasury/backend";
import type { TreasuryRecords } from "@/lib/treasury/records";
import { session } from "./session";

/** Mid-month, so every sample proposal is in the situation its title is meant to show. */
export const NOW = Date.UTC(2026, 11, 30, 12);

// Radix Select relies on pointer-capture and scrolling APIs that jsdom lacks.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
// Radix Checkbox measures itself.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// The sidebar asks for the screen size.
window.matchMedia ??= (media) =>
  ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;

/** Starts a fresh demo: real screens on the contract's rules, at a fixed time. */
export function startDemo({
  as = null,
  treasuryId = NEBULA,
  gateway,
  records,
}: {
  as?: { address: string } | null;
  treasuryId?: string;
  gateway?: Partial<TreasuryGateway>;
  records?: Partial<TreasuryRecords>;
} = {}): Backend & { demo: DemoStore } {
  const demo = new DemoStore(seedDemo, undefined, () => NOW);
  const real = demoBackend(demo);
  const backend = {
    demo,
    gateway: gateway ? Object.assign(Object.create(real.gateway) as TreasuryGateway, gateway) : real.gateway,
    records: records ? Object.assign(Object.create(real.records) as TreasuryRecords, records) : real.records,
  };
  setBackend(backend);
  session.address = as?.address ?? null;
  session.params = { treasuryId };
  session.push.mockReset();
  session.setConnectDialogOpen.mockReset();
  window.localStorage.clear();
  return backend;
}

export function show(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <TxProvider>{ui}</TxProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

/** The open proposal with this title. */
export async function proposalId({ gateway, records }: Backend, title: string): Promise<string> {
  const texts = await records.getTexts(NEBULA);
  const found = (await gateway.getProposals(NEBULA)).find(
    ({ proposal: p }) => p.status === "Pending" && p.metadataHash && texts[p.metadataHash]?.title === title,
  );
  if (!found) throw new Error(`No open proposal called "${title}"`);
  return found.proposal.id.toString();
}

/** In the transaction dialog: wait for the check, read what it says, sign, and close it. */
export async function signDialog(confirm: string): Promise<string> {
  const user = userEvent.setup();
  const dialog = await screen.findByRole("dialog");
  const button = within(dialog).getByRole("button", { name: confirm });
  await waitFor(() => {
    if ((button as HTMLButtonElement).disabled) throw new Error("still checking");
  });
  const text = dialog.textContent ?? "";
  await user.click(button);
  await within(dialog).findByText(/Confirmed in ledger/, undefined, { timeout: 5000 });
  await user.click(within(dialog).getByRole("button", { name: "Done" }));
  return text;
}

export async function choose(label: string, option: RegExp | string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}
