"use client";

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { ActionSummary } from "@/components/features/action-summary";
import { defaultDays, usePropose } from "@/components/features/use-propose";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { TreasuryView } from "@/lib/contract/gateway";
import { type ProposalItem, useProposals } from "@/lib/query/hooks";
import { type Change, changeProblem, isUnchanged, losesApprovals } from "@/lib/treasury/changes";
import { actionTitle, approvalsNeeded, duration, list, plural, waitingPeriod } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";

export interface ChangeProps {
  view: TreasuryView;
  names: Names;
}

interface Props<S> extends ChangeProps {
  /** Opens the dialog. */
  trigger: React.ReactNode;
  title: string;
  description?: string;
  /** What the form starts with. */
  start: S;
  /** The change these values ask for. Undefined until the form is filled in. */
  build: (values: S) => Change | undefined;
  fields?: (values: S, set: (change: Partial<S>) => void) => React.ReactNode;
  /** The treasury including what the form looked up, such as a new token's name. */
  viewWith?: (values: S) => TreasuryView;
  onProposed?: (values: S) => void;
}

/** One rule change, from filling it in to proposing it. Nobody can change a rule directly. */
export function ChangeDialog<S extends object>({ trigger, ...form }: Props<S>) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <ChangeForm {...form} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ChangeForm<S extends object>({
  view,
  names,
  title,
  description,
  start,
  build,
  fields,
  viewWith,
  onProposed,
  close,
}: Omit<Props<S>, "trigger"> & { close: () => void }) {
  const [values, setValues] = useState(start);
  const [why, setWhy] = useState("");
  const shown = viewWith?.(values) ?? view;
  const propose = usePropose(shown, names);
  const { items } = useProposals(view.id);

  const action = build(values);
  const context = { view: shown, names };
  const unchanged = action && isUnchanged(context, action);
  const problem = action && !unchanged ? changeProblem(shown, action) : undefined;

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!action || unchanged || problem) return;
        close();
        propose({
          action,
          title: actionTitle(action, context),
          description: why.trim(),
          days: defaultDays(view, action),
          onProposed: () => onProposed?.(values),
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description ?? "Members have to approve this before it happens."}</DialogDescription>
      </DialogHeader>

      {fields?.(values, (change) => setValues((v) => ({ ...v, ...change })))}

      {/* Always present, so screen readers hear it change. */}
      <div aria-live="polite" className="space-y-3">
        {unchanged && <p className="text-muted-foreground text-sm">This is how it is now.</p>}
        {action && !unchanged && <ActionSummary action={action} view={shown} names={names} />}
        {problem && (
          <p className="border-destructive/40 text-destructive flex items-start gap-2 rounded-lg border p-3 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{problem}</span>
          </p>
        )}
        {action && !unchanged && !problem && <Consequences action={action} view={shown} items={items ?? []} />}
      </div>

      <Field>
        <FieldLabel htmlFor="change-why">
          Why? <span className="text-muted-foreground font-normal">(optional)</span>
        </FieldLabel>
        <Textarea
          id="change-why"
          rows={2}
          maxLength={2000}
          placeholder="Helps the others decide"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
      </Field>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={!action || unchanged || !!problem}>
          Review
        </Button>
      </DialogFooter>
    </form>
  );
}

/** What it takes, and what else it affects. */
function Consequences({ action, view, items }: { action: Change; view: TreasuryView; items: ProposalItem[] }) {
  const wait = waitingPeriod(view, action);
  const affected = losesApprovals(action, items);
  return (
    <div className="bg-muted/50 space-y-1 rounded-lg p-3 text-sm">
      <p>
        Needs <strong className="font-medium">{plural(approvalsNeeded(view, action) ?? 0, "approval")}</strong>
        {wait && (
          <>
            , then waits <strong className="font-medium">{duration(wait)}</strong>
          </>
        )}
        .
      </p>
      {affected.length > 0 && (
        <p className="text-muted-foreground">
          Once it is applied, {plural(affected.length, "open proposal")} ({list(affected.map((i) => `#${i.id}`))}){" "}
          {affected.length === 1 ? "needs" : "need"} new approvals, because the rules they were approved under changed.
        </p>
      )}
    </div>
  );
}
