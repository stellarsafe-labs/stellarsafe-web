// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TxProvider, useTx, type TxRequest } from "../tx-provider";
import { WalletError } from "@/lib/wallet/types";
import { ContractError, ContractErrorCode, StellarSafeError } from "@stellarsafe/sdk";
import type { PreparedWrite, WriteReceipt } from "@/lib/contract/gateway";

const wallet = vi.hoisted(() => ({ address: "GADDR" as string | null, sign: vi.fn() }));
vi.mock("@/lib/wallet/wallet-provider", () => ({ useWallet: () => wallet }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/telemetry", () => ({ reportError }));

function Trigger<T>({ req }: { req: TxRequest<T> }) {
  const run = useTx();
  return <button onClick={() => run(req)}>start</button>;
}

function setup<T>(req: Partial<TxRequest<T>> & Pick<TxRequest<T>, "prepare">) {
  const full: TxRequest<T> = { title: "Approve payment", confirmLabel: "Sign & approve", ...req };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TxProvider>
        <Trigger req={full} />
      </TxProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const receipt = <T,>(result: T): WriteReceipt<T> => ({ hash: "abc123", ledger: 4242, result });
/** A call the contract accepted when it was tried. */
const accepted = <T,>(result: T, submit: PreparedWrite<T>["submit"] = async () => receipt(result)) => ({
  result,
  fee: 12_345n,
  submit: vi.fn(submit),
});
const confirm = () => screen.findByRole("button", { name: "Sign & approve" });
async function review() {
  await screen.findByText(/this will work right now/);
  return confirm();
}

describe("TxProvider", () => {
  afterEach(cleanup);
  beforeEach(() => {
    wallet.address = "GADDR";
    reportError.mockClear();
  });

  it("tries the call first, shows its result, and only signs when asked", async () => {
    const write = accepted(7, async (_sign, onStage) => {
      onStage?.("signing");
      return receipt(7);
    });
    const prepare = vi.fn(async () => write);
    const onSuccess = vi.fn();
    const user = setup({ prepare, onSuccess, summary: (n: number) => <p>Approval {n}</p> });

    await user.click(screen.getByText("start"));
    expect(screen.getByRole("dialog", { name: "Approve payment" })).toBeInTheDocument();
    const button = await review();
    expect(prepare).toHaveBeenCalledWith("GADDR");
    expect(screen.getByText("Approval 7")).toBeInTheDocument();
    expect(write.submit).not.toHaveBeenCalled();

    await user.click(button);
    expect(await screen.findByText("Confirmed in ledger 4,242")).toBeInTheDocument();
    expect(write.submit).toHaveBeenCalledWith(wallet.sign, expect.any(Function));
    expect(onSuccess).toHaveBeenCalledWith(receipt(7));
  });

  it("can't be signed while the call is still being checked", async () => {
    const user = setup({ prepare: () => new Promise<PreparedWrite<void>>(() => {}) });
    await user.click(screen.getByText("start"));
    expect(screen.getByText(/Checking with the contract/)).toBeInTheDocument();
    expect(await confirm()).toBeDisabled();
  });

  it("ignores a check whose dialog was closed", async () => {
    let finish!: (w: PreparedWrite<string>) => void;
    const prepare = vi
      .fn<() => Promise<PreparedWrite<string>>>()
      .mockImplementationOnce(() => new Promise((r) => (finish = r)))
      .mockResolvedValueOnce(accepted("second"));
    const user = setup({ prepare, summary: (r) => <p>{r} call</p> });
    await user.click(screen.getByText("start"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByText("start"));
    await review();
    finish(accepted("first"));
    await Promise.resolve();
    expect(screen.getByText("second call")).toBeInTheDocument();
    expect(screen.queryByText("first call")).not.toBeInTheDocument();
  });

  it("explains a wallet rejection without reporting it as a bug, and checks again on retry", async () => {
    const prepare = vi
      .fn<() => Promise<PreparedWrite<void>>>()
      .mockResolvedValueOnce(
        accepted(undefined, async () => {
          throw new WalletError("nope", "rejected");
        }),
      )
      .mockResolvedValueOnce(accepted(undefined));
    const user = setup({ prepare });

    await user.click(screen.getByText("start"));
    await user.click(await review());
    expect(await screen.findByText("You rejected the request in your wallet.")).toBeInTheDocument();
    expect(reportError).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await user.click(await review());
    expect(await screen.findByText("Confirmed in ledger 4,242")).toBeInTheDocument();
    expect(prepare).toHaveBeenCalledTimes(2);
  });

  it("shows what the contract refused, before anything is signed, and doesn't report it", async () => {
    const user = setup({ prepare: vi.fn().mockRejectedValue(new ContractError(ContractErrorCode.Unauthorized)) });
    await user.click(screen.getByText("start"));
    expect(await screen.findByText("Not done")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign & approve" })).not.toBeInTheDocument();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("reports unexpected errors to telemetry", async () => {
    const user = setup({ prepare: vi.fn().mockRejectedValue(new Error("RPC down")) });
    await user.click(screen.getByText("start"));
    expect(await screen.findByText("RPC down")).toBeInTheDocument();
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("offers no retry when a sent transaction may still succeed", async () => {
    const write = accepted(undefined, async () => {
      throw new StellarSafeError("TRANSACTION_TIMEOUT", "Still waiting for the network.");
    });
    const user = setup({ prepare: async () => write });
    await user.click(screen.getByText("start"));
    await user.click(await review());
    expect(await screen.findByText("Not confirmed yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("refuses to run without a connected wallet", async () => {
    wallet.address = null;
    const prepare = vi.fn();
    const user = setup({ prepare });
    await user.click(screen.getByText("start"));
    expect(await screen.findByText("Connect a wallet first.")).toBeInTheDocument();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("can't be dismissed while the transaction is in flight", async () => {
    let finish!: (r: WriteReceipt<void>) => void;
    const write = accepted<void>(undefined, () => new Promise((r) => (finish = r)));
    const user = setup({ prepare: async () => write });
    await user.click(screen.getByText("start"));
    await user.click(await review());

    expect(screen.getByRole("button", { name: /Working/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    finish(receipt(undefined));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
  });
});
