"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { ContractError, isStellarSafeError } from "@stellarsafe/sdk";
import { CheckCircle2, CircleAlert, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isDemo } from "@/lib/config";
import type { PreparedWrite, SubmitStage, WriteReceipt } from "@/lib/contract/gateway";
import { formatAmount } from "@/lib/domain/amount";
import { useRefreshTreasury } from "@/lib/query/hooks";
import { explorer, network } from "@/lib/stellar/network";
import { reportError } from "@/lib/telemetry";
import { errorText } from "@/lib/treasury/status";
import { cn } from "@/lib/utils";
import { WalletError } from "@/lib/wallet/types";
import { useWallet } from "@/lib/wallet/wallet-provider";

export interface TxRequest<T> {
  title: string;
  description?: string;
  /** Exactly what will happen. Gets the result the contract returned when it was tried. */
  summary?: (result: T) => React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Reloaded afterwards. Defaults to every treasury. */
  treasuryId?: string;
  successMessage?: string;
  /** Try the call without signing. Nothing is sent. */
  prepare: (address: string) => Promise<PreparedWrite<T>>;
  onSuccess?: (receipt: WriteReceipt<T>) => void;
}

/** checking: trying the call. review: the user decides. Then signing and submitting. */
type Phase = "checking" | "review" | SubmitStage | "success" | "error";

interface TxContextValue {
  run: <T>(req: TxRequest<T>) => void;
}

const Ctx = createContext<TxContextValue | null>(null);

const STAGES: { id: Phase; label: string }[] = [
  { id: "signing", label: "Waiting for you to sign in your wallet" },
  { id: "submitting", label: `Sending to ${isDemo ? "the demo network" : network.label} and waiting for confirmation` },
];

function friendlyError(e: unknown): string {
  if (e instanceof WalletError && e.code === "rejected") return "You rejected the request in your wallet.";
  return errorText(e);
}

/** It was sent, but we don't know what became of it. Sending it again could do it twice. */
const maySucceedLater = (e: unknown) => isStellarSafeError(e) && e.code === "TRANSACTION_TIMEOUT";

export function TxProvider({ children }: { children: React.ReactNode }) {
  const refresh = useRefreshTreasury();
  const { address, sign } = useWallet();
  const [req, setReq] = useState<TxRequest<unknown> | null>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("checking");
  const [prepared, setPrepared] = useState<PreparedWrite<unknown> | null>(null);
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);
  const [receipt, setReceipt] = useState<WriteReceipt<unknown> | null>(null);
  /** Ignore the outcome of a check whose dialog was closed or replaced. */
  const attempt = useRef(0);
  const submitting = useRef(false);

  const fail = (e: unknown) => {
    // The contract or the user saying no is expected. Anything else may be a bug.
    if (!(e instanceof ContractError) && !(e instanceof WalletError)) reportError(e, "tx");
    setError({ text: friendlyError(e), retry: !maySucceedLater(e) });
    setPhase("error");
  };

  const check = useCallback(
    async (request: TxRequest<unknown>) => {
      const mine = ++attempt.current;
      setError(null);
      setPrepared(null);
      setPhase("checking");
      try {
        if (!address) throw new WalletError("Connect a wallet first.");
        const write = await request.prepare(address);
        if (attempt.current !== mine) return;
        setPrepared(write);
        setPhase("review");
      } catch (e) {
        if (attempt.current === mine) fail(e);
      }
    },
    [address],
  );

  const run = useCallback(
    <T,>(r: TxRequest<T>) => {
      // T is only ever produced and consumed by this same request, so it is safe to forget it here.
      const request = r as unknown as TxRequest<unknown>;
      setReq(request);
      setReceipt(null);
      setOpen(true);
      void check(request);
    },
    [check],
  );

  const submit = async () => {
    if (!req || !prepared || submitting.current) return;
    submitting.current = true;
    setPhase("signing");
    try {
      const done = await prepared.submit(sign, setPhase);
      setReceipt(done);
      setPhase("success");
      await refresh(req.treasuryId);
      toast.success(req.successMessage ?? `${req.title}: done`);
      req.onSuccess?.(done);
    } catch (e) {
      fail(e);
    } finally {
      submitting.current = false;
    }
  };

  const running = phase === "signing" || phase === "submitting";
  const stageIndex = STAGES.findIndex((s) => s.id === phase);
  const setDialogOpen = (next: boolean) => {
    // Don't allow closing mid-flight: it may already be sent.
    if (!next && running) return;
    if (!next) attempt.current++;
    setOpen(next);
  };

  return (
    <Ctx.Provider value={{ run }}>
      {children}
      <Dialog open={open} onOpenChange={setDialogOpen}>
        <DialogContent
          showCloseButton={!running}
          onEscapeKeyDown={(e) => running && e.preventDefault()}
          onInteractOutside={(e) => running && e.preventDefault()}
          className="sm:max-w-lg"
        >
          {req && (
            <>
              <DialogHeader>
                <DialogTitle>{req.title}</DialogTitle>
                {req.description && <DialogDescription>{req.description}</DialogDescription>}
              </DialogHeader>

              {phase === "checking" && (
                <p className="text-muted-foreground flex items-center gap-2 py-4 text-sm" role="status">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Checking with the contract that this will
                  work…
                </p>
              )}

              {phase === "review" && prepared && (
                <div className="space-y-4">
                  {req.summary?.(prepared.result)}
                  <p className="text-muted-foreground flex items-start gap-2 text-xs">
                    <ShieldCheck className="text-success mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                      Checked with the contract: this will work right now. Nothing happens until you sign.{" "}
                      {isDemo
                        ? "The demo has no network fee."
                        : `Network fee: up to ${formatAmount(prepared.fee, { maxFraction: 7 })} XLM, paid by you.`}
                    </span>
                  </p>
                </div>
              )}

              {running && (
                <ol className="space-y-3" aria-live="polite" aria-label="Transaction progress">
                  {STAGES.map((s, i) => {
                    const done = i < stageIndex;
                    const active = i === stageIndex;
                    return (
                      <li key={s.id} className="flex items-center gap-3 text-sm">
                        <span
                          className={cn(
                            "flex size-6 items-center justify-center rounded-full border text-xs",
                            done && "border-success bg-success/10 text-success",
                            active && "border-primary text-primary",
                            !done && !active && "text-muted-foreground",
                          )}
                          aria-hidden
                        >
                          {done ? (
                            <CheckCircle2 className="size-4" />
                          ) : active ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            i + 1
                          )}
                        </span>
                        <span className={cn(!done && !active && "text-muted-foreground", active && "font-medium")}>
                          {s.label}
                          <span className="sr-only">{done ? " (done)" : active ? " (in progress)" : ""}</span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {phase === "success" && receipt && (
                <div className="flex flex-col items-center gap-3 py-2 text-center" role="status">
                  <CheckCircle2 className="text-success size-10" aria-hidden />
                  <div>
                    <p className="font-medium">Confirmed in ledger {receipt.ledger.toLocaleString()}</p>
                    <p className="text-muted-foreground mt-1 font-mono text-xs break-all">{receipt.hash}</p>
                  </div>
                  {!isDemo && (
                    <a
                      href={explorer.tx(receipt.hash)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
                    >
                      View on Stellar Expert <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              )}

              {phase === "error" && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden />
                  <AlertTitle>{error?.retry === false ? "Not confirmed yet" : "Not done"}</AlertTitle>
                  <AlertDescription>{error?.text}</AlertDescription>
                </Alert>
              )}

              <DialogFooter>
                {(phase === "checking" || phase === "review") && (
                  <>
                    <Button variant="outline" onClick={() => setDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button
                      variant={req.destructive ? "destructive" : "default"}
                      onClick={submit}
                      disabled={phase === "checking"}
                    >
                      {req.confirmLabel}
                    </Button>
                  </>
                )}
                {running && (
                  <Button disabled>
                    <Loader2 className="animate-spin" aria-hidden /> Working…
                  </Button>
                )}
                {phase === "success" && <Button onClick={() => setDialogOpen(false)}>Done</Button>}
                {phase === "error" && (
                  <>
                    <Button variant="outline" onClick={() => setDialogOpen(false)}>
                      Close
                    </Button>
                    {error?.retry && <Button onClick={() => check(req)}>Try again</Button>}
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

export function useTx() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTx must be used inside <TxProvider>");
  return ctx.run;
}
