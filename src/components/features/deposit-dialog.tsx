"use client";

import { useState } from "react";
import { ArrowDownLeft } from "lucide-react";
import { CopyButton } from "@/components/shared/copy-button";
import { useTx } from "@/components/tx/tx-provider";
import { TxSummary } from "@/components/tx/tx-summary";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isDemo } from "@/lib/config";
import type { TreasuryView } from "@/lib/contract/gateway";
import { tryParseAmount } from "@/lib/domain/amount";
import { getBackend } from "@/lib/treasury/backend";
import { money, tokenSymbol } from "@/lib/treasury/describe";
import { useWallet } from "@/lib/wallet/wallet-provider";

/** Anyone can add money. Only taking it out needs approvals. */
export function DepositDialog({ view }: { view: TreasuryView }) {
  const run = useTx();
  const { address, setConnectDialogOpen } = useWallet();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [token, setToken] = useState(view.assets[0]?.token ?? "");
  const decimals = view.assets.find((a) => a.token === token)?.info.details?.decimals;
  const units = decimals === undefined ? null : tryParseAmount(amount, decimals);
  const valid = units !== null && units > 0n;

  const deposit = () => {
    if (!valid) return;
    setOpen(false);
    run({
      treasuryId: view.id,
      title: "Deposit into this treasury",
      description: "The money moves from your wallet to the treasury. Getting it back out needs the members' approval.",
      summary: () => <TxSummary rows={[["Amount", money(view, token, units)]]} />,
      confirmLabel: "Sign and deposit",
      successMessage: "Deposit received",
      prepare: (from) => getBackend().gateway.deposit(view.id, from, token, units),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <ArrowDownLeft aria-hidden /> Deposit
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add money to this treasury</DialogTitle>
          <DialogDescription>Anyone can deposit, and it needs no approval.</DialogDescription>
        </DialogHeader>
        {view.assets.length === 0 ? (
          <p className="text-sm">
            This treasury has no payment rules for any token yet, so money sent to it could not be paid out.
          </p>
        ) : (
          <div className="space-y-5">
            {view.assets.length > 1 && (
              <Field>
                <FieldLabel htmlFor="deposit-token">Token</FieldLabel>
                <Select value={token} onValueChange={setToken}>
                  <SelectTrigger id="deposit-token" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {view.assets.map((a) => (
                      <SelectItem key={a.token} value={a.token}>
                        {tokenSymbol(view, a.token)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field data-invalid={(amount !== "" && !valid) || undefined}>
              <FieldLabel htmlFor="deposit-amount">Amount</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="deposit-amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={(amount !== "" && !valid) || undefined}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>{tokenSymbol(view, token)}</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              {amount !== "" && !valid ? (
                <FieldError>
                  {decimals === undefined
                    ? "Couldn't read this token, so amounts would be a guess."
                    : "Enter an amount greater than 0."}
                </FieldError>
              ) : (
                <FieldDescription>
                  {isDemo ? "Pretend money, for the demo." : "Paid from your connected wallet."}
                </FieldDescription>
              )}
            </Field>
            {!isDemo && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Or send it to the treasury&apos;s address</p>
                <div className="bg-muted/40 flex items-center gap-2 rounded-lg border p-2">
                  <code className="min-w-0 flex-1 text-xs break-all">{view.id}</code>
                  <CopyButton value={view.id} label="Copy the treasury's address" />
                </div>
                <p className="text-muted-foreground text-xs">
                  Only send {view.assets.map((a) => tokenSymbol(view, a.token)).join(" or ")}. Other tokens can&apos;t
                  be paid out. A direct transfer doesn&apos;t show up in this treasury&apos;s history.
                </p>
              </div>
            )}
          </div>
        )}
        {view.assets.length > 0 && (
          <DialogFooter>
            {address ? (
              <Button onClick={deposit} disabled={!valid}>
                Review
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setOpen(false);
                  setConnectDialogOpen(true);
                }}
              >
                Connect wallet
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
