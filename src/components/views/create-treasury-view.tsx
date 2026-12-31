"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CircleAlert, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  BudgetsStep,
  MembersStep,
  PaymentsStep,
  RecipientsStep,
  RulesStep,
} from "@/components/features/create-treasury/steps";
import { ReviewStep } from "@/components/features/create-treasury/review-step";
import { STEPS, firstProblem, startSetup, toInit } from "@/components/features/create-treasury/setup";
import { StepNav } from "@/components/features/create-treasury/step-nav";
import { PageHeader } from "@/components/shared/page-header";
import { useTx } from "@/components/tx/tx-provider";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { isDemo } from "@/lib/config";
import { network } from "@/lib/stellar/network";
import { getBackend } from "@/lib/treasury/backend";
import { plural } from "@/lib/treasury/describe";
import { setAddressLabel, setDepartmentLabel, useNames } from "@/lib/treasury/labels";
import { useWallet } from "@/lib/wallet/wallet-provider";

export function CreateTreasuryView() {
  const { address, status, setConnectDialogOpen } = useWallet();
  if (status === "restoring") return <Skeleton className="h-96" />;
  if (address) return <Wizard me={address} />;
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Wallet />
        </EmptyMedia>
        <EmptyTitle>Connect a wallet to create a treasury</EmptyTitle>
        <EmptyDescription>
          It pays the network fee. It gets no special rights: those come from the roles you give each member.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={() => setConnectDialogOpen(true)}>Connect wallet</Button>
      </EmptyContent>
    </Empty>
  );
}

function Wizard({ me }: { me: string }) {
  const router = useRouter();
  const run = useTx();
  const { ensureApiSession } = useWallet();
  const names = useNames("");
  const [setup, setSetup] = useState(() => startSetup(me));
  const [step, setStep] = useState(0);
  /** Don't complain about a step before the user is done with it. */
  const [tried, setTried] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const problem = firstProblem(setup, step);
  const review = step === STEPS.length - 1;
  const set = (change: Partial<typeof setup>) => setSetup((s) => ({ ...s, ...change }));

  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    // Start reading at the top of the new step.
    heading.current?.focus();
  }, [step]);

  const go = (to: number) => {
    setTried(false);
    setStep(to);
  };

  const create = () => {
    const { gateway, records } = getBackend();
    const info = { name: setup.name.trim(), description: setup.description.trim() || undefined };
    run<string>({
      title: "Create this treasury",
      description: isDemo
        ? "Creates it in your browser only."
        : `Puts a new treasury contract on Stellar ${network.label}. You pay the network fee.`,
      summary: (id) => (
        <div className="space-y-2 text-sm">
          <p>
            <strong className="font-medium">{info.name}</strong>, with {plural(setup.members.length, "member")} and{" "}
            {plural(setup.budgets.length, "budget")}. From then on, only members together can change it.
          </p>
          <p className="text-muted-foreground">
            Its address: <span className="font-mono text-xs break-all">{id}</span>
          </p>
        </div>
      ),
      confirmLabel: "Sign and create",
      successMessage: "Treasury created",
      prepare: async (source) => {
        await ensureApiSession();
        return gateway.deploy(source, toInit(setup));
      },
      onSuccess: ({ result: id }) => {
        for (const p of [...setup.members, ...setup.recipients]) {
          if (p.name.trim()) setAddressLabel(p.address.trim(), p.name);
        }
        setup.budgets.forEach((b, i) => b.name.trim() && setDepartmentLabel(id, i + 1, b.name));
        // The treasury exists either way. Its name can be set again in Settings.
        records
          .saveInfo(id, info)
          .catch(() => toast.error("The treasury was created, but its name wasn't saved. Try again in Settings."))
          .finally(() => router.push(`/t/${id}`));
      },
    });
  };

  const next = () => {
    if (problem) {
      setTried(true);
      return;
    }
    if (review) create();
    else go(step + 1);
  };

  const props = { setup, set };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Create a treasury"
        description="You set the first rules. The contract then checks them on every payment, and only members together can change them."
      />
      <StepNav steps={STEPS} current={step} />
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {STEPS[step]}
        </h2>
        {step === 0 && (
          <MembersStep
            {...props}
            me={me}
            nameHint={
              getBackend().records.shared
                ? "Members see this name. It is not stored in the contract."
                : "Only you see this name, in this browser. It is not stored in the contract."
            }
          />
        )}
        {step === 1 && <PaymentsStep {...props} />}
        {step === 2 && <BudgetsStep {...props} />}
        {step === 3 && <RecipientsStep {...props} />}
        {step === 4 && <RulesStep {...props} />}
        {review && !problem && <ReviewStep setup={setup} names={names} me={me} onEdit={go} />}

        <div role="alert">
          {problem && (tried || review) && (
            <p className="border-destructive/40 text-destructive flex items-start gap-2 rounded-lg border p-3 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{problem.step === step ? problem.text : `${STEPS[problem.step]}: ${problem.text}`}</span>
            </p>
          )}
        </div>

        <div className="flex justify-between gap-2">
          <Button type="button" variant="outline" onClick={() => go(step - 1)} disabled={step === 0}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          {review && problem ? (
            <Button type="button" onClick={() => go(problem.step)}>
              Go to {STEPS[problem.step].toLowerCase()}
            </Button>
          ) : (
            <Button type="submit">
              {review ? "Create treasury" : "Continue"} {!review && <ArrowRight aria-hidden />}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
