"use client";

import Link from "next/link";
import { useMemo } from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { hasRole } from "@stellarsafe/sdk";
import { ArrowLeft, Info, ShieldAlert } from "lucide-react";
import { PaymentPreview } from "@/components/features/new-proposal/payment-preview";
import { ProposalFormCard } from "@/components/features/new-proposal/proposal-form-card";
import { type PaymentValues, openDays, paymentSchema } from "@/components/features/new-proposal/schema";
import { defaultDays, usePropose } from "@/components/features/use-propose";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { TreasuryView } from "@/lib/contract/gateway";
import { tryParseAmount } from "@/lib/domain/amount";
import { useMe, useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { isStellarAddress } from "@/lib/stellar/address";
import { getBackend } from "@/lib/treasury/backend";
import { waitingPeriod } from "@/lib/treasury/describe";
import { useNames } from "@/lib/treasury/labels";
import { useWallet } from "@/lib/wallet/wallet-provider";

export function NewProposalView() {
  const id = useTreasuryId();
  const { data: view } = useTreasury(id);
  const { address, setConnectDialogOpen } = useWallet();
  const me = useMe(id);
  if (!view) return <Skeleton className="h-[480px]" />;
  const canPropose = !!me && hasRole(me.roles, "Proposer");

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link href={`/t/${id}/proposals`}>
          <ArrowLeft aria-hidden /> Proposals
        </Link>
      </Button>
      <PageHeader
        title="Propose a payment"
        description="Say who to pay and why. Members approve it before any money moves."
      />
      {!address ? (
        <Alert className="mb-6">
          <Info aria-hidden />
          <AlertTitle>Connect a wallet to propose</AlertTitle>
          <AlertDescription>
            You can fill in the form, but a member who is a proposer has to sign it.
            <Button size="sm" className="mt-2 flex w-fit" onClick={() => setConnectDialogOpen(true)}>
              Connect wallet
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        !canPropose && (
          <Alert className="mb-6" variant="destructive">
            <ShieldAlert aria-hidden />
            <AlertTitle>You can&apos;t propose payments here</AlertTitle>
            <AlertDescription>Only members with the proposer role can. Ask one of them to propose it.</AlertDescription>
          </Alert>
        )
      )}
      {view.assets.length === 0 ? (
        <Alert>
          <Info aria-hidden />
          <AlertTitle>This treasury can&apos;t pay anything yet</AlertTitle>
          <AlertDescription>Its members first have to agree on payment rules for a token.</AlertDescription>
        </Alert>
      ) : (
        <PaymentForm view={view} disabled={!canPropose} />
      )}
    </>
  );
}

function PaymentForm({ view, disabled }: { view: TreasuryView; disabled: boolean }) {
  const { id } = view;
  const names = useNames(id);
  const propose = usePropose(view, names);
  const decimalsOf = (token: string) => view.assets.find((a) => a.token === token)?.info.details?.decimals ?? 0;

  const resolver: Resolver<PaymentValues> = (values, context, options) =>
    zodResolver(paymentSchema(decimalsOf(values.token)))(values, context, options);
  const form = useForm<PaymentValues>({
    resolver,
    defaultValues: {
      title: "",
      description: "",
      token: view.assets[0].token,
      recipient: "",
      amount: "",
      department: "",
      days: String(defaultDays(view)),
    },
    mode: "onTouched",
  });
  const values = useWatch({ control: form.control }) as PaymentValues;

  const toPayment = (v: PaymentValues) => ({
    token: v.token,
    to: v.recipient.trim(),
    amount: tryParseAmount(v.amount, decimalsOf(v.token)) ?? 0n,
    department: v.department === "" ? -1 : Number(v.department),
  });
  const draft = useMemo(() => {
    const payment = toPayment(values);
    if (payment.amount <= 0n) return undefined;
    return { ...payment, to: isStellarAddress(payment.to) ? payment.to : "" };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toPayment only reads the view
  }, [values, view]);

  const onSubmit = (v: PaymentValues) =>
    propose({
      action: { type: "Payment", ...toPayment(v) },
      title: v.title,
      description: v.description,
      days: Number(v.days),
    });

  const wait = draft && waitingPeriod(view, { type: "Payment", ...draft });
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <ProposalFormCard
        className="lg:col-span-3"
        form={form}
        view={view}
        names={names}
        token={values.token}
        days={openDays(view.config.maxProposalTtl, wait)}
        textShared={getBackend().records.shared}
        formId="payment-form"
        onSubmit={form.handleSubmit(onSubmit)}
      />
      <div className="lg:col-span-2">
        <PaymentPreview view={view} names={names} payment={draft} formId="payment-form" disabled={disabled} />
      </div>
    </div>
  );
}
