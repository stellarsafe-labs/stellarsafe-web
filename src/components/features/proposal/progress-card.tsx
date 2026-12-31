import { Check, CircleDashed, Hourglass, OctagonAlert, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TreasuryView } from "@/lib/contract/gateway";
import { fmtDateTime, fmtRelative } from "@/lib/format";
import type { ProposalItem } from "@/lib/query/hooks";
import { duration, waitingPeriod } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { executorsText } from "@/lib/treasury/permissions";
import { timeLeft } from "@/lib/treasury/status";
import { cn } from "@/lib/utils";

interface Props {
  item: ProposalItem;
  view: TreasuryView;
  names: Names;
  now: number;
}

type StepState = "done" | "now" | "later";

function Step({ state, title, children }: { state: StepState; title: string; children?: React.ReactNode }) {
  const Icon = state === "done" ? Check : state === "now" ? Hourglass : CircleDashed;
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border",
          state === "done" && "border-success bg-success/10 text-success",
          state === "now" && "border-primary text-primary",
          state === "later" && "text-muted-foreground",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 text-sm">
        <p className={cn("font-medium", state === "later" && "text-muted-foreground")}>
          {title}
          <span className="sr-only">
            {state === "done" ? " (done)" : state === "now" ? " (now)" : " (not started)"}
          </span>
        </p>
        {children && <div className="text-muted-foreground">{children}</div>}
      </div>
    </li>
  );
}

/** Answers "what is this waiting for?": the steps left, and what is in the way. */
export function ProgressCard({ item, view, names, now }: Props) {
  const { proposal, status } = item;
  const { stage, approvals, required } = status;
  const payment = proposal.action.type === "Payment";
  const delay = waitingPeriod(view, proposal.action);
  const closedAt = Number(proposal.closedAt ?? proposal.expiresAt) * 1000;

  if (!status.open) {
    const text = {
      executed: payment ? "Paid" : "Applied",
      cancelled: "Cancelled",
      expired: "Closed without being carried out",
    }[stage as "executed" | "cancelled" | "expired"];
    const Icon = stage === "executed" ? Check : X;
    return (
      <Card>
        <CardContent className="flex items-center gap-3 text-sm">
          <Icon className={cn("size-5 shrink-0", stage === "executed" && "text-success")} aria-hidden />
          <p>
            <span className="font-medium">{text}</span> on {fmtDateTime(closedAt)}
          </p>
        </CardContent>
      </Card>
    );
  }

  const enough = required !== undefined && approvals >= required;
  const waited = stage === "ready" || (status.readyAt !== undefined && now >= status.readyAt);
  return (
    <Card>
      <CardHeader>
        <CardTitle>What happens next</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {stage === "blocked" && (
          <p className="border-warning/40 bg-warning/10 flex items-start gap-2 rounded-lg border p-3 text-sm">
            <OctagonAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-medium">Can&apos;t go ahead now.</span> {status.reason}
            </span>
          </p>
        )}
        {stage !== "blocked" && status.problem && (
          <p className="border-warning/40 bg-warning/10 flex items-start gap-2 rounded-lg border p-3 text-sm">
            <OctagonAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-medium">As things stand, this can&apos;t be applied,</span> even with every
              approval. {status.problem}
            </span>
          </p>
        )}
        {status.approvalsLost > 0 && (
          <p className="border-warning/40 bg-warning/10 rounded-lg border p-3 text-sm">
            Some approvals no longer count, because the rules or members changed after they were given. Those members
            can approve again.
          </p>
        )}
        <ol className="space-y-4">
          <Step state={enough ? "done" : "now"} title={`${approvals} of ${required ?? "?"} approvals`}>
            {!enough && required !== undefined && `${required - approvals} more needed.`}
          </Step>
          {delay && (
            <Step state={!enough ? "later" : waited ? "done" : "now"} title={`Waiting period of ${duration(delay)}`}>
              {!enough
                ? "Starts after the last approval, so there is time to stop a mistake."
                : !waited &&
                  status.readyAt && (
                    <>
                      <span className="text-foreground tabular font-medium" role="timer">
                        {timeLeft(status.readyAt - now)}
                      </span>{" "}
                      left, until {fmtDateTime(status.readyAt)}. A guardian can still stop it.
                    </>
                  )}
            </Step>
          )}
          <Step state={stage === "ready" ? "now" : "later"} title={payment ? "Pay" : "Apply the change"}>
            {`By ${executorsText(item, view, names)}.`}
          </Step>
        </ol>
        <p className="text-muted-foreground border-t pt-3 text-xs">
          Closes on {fmtDateTime(Number(proposal.expiresAt) * 1000)} (
          {fmtRelative(Number(proposal.expiresAt) * 1000, now)}). After that it can&apos;t be carried out.
        </p>
      </CardContent>
    </Card>
  );
}
