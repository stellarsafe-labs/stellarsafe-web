import type { Action } from "@stellarsafe/sdk";
import { ArrowRight } from "lucide-react";
import type { TreasuryView } from "@/lib/contract/gateway";
import { actionAddress, actionChanges, actionTitle } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";

/** Exactly what an action does, read from the contract: what changes, from what, to what, and for whom. */
export function ActionSummary({ action, view, names }: { action: Action; view: TreasuryView; names: Names }) {
  const address = actionAddress(action);
  return (
    <div className="rounded-lg border text-sm">
      <p className="border-b px-3 py-2 font-medium">{actionTitle(action, { view, names })}</p>
      <dl className="divide-y">
        {actionChanges(action, { view, names }).map((c) => (
          <div key={c.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2">
            <dt className="text-muted-foreground">{c.label}</dt>
            <dd className="min-w-0 font-medium break-words">
              {c.before !== undefined && c.before !== c.after && (
                <>
                  <span className="sr-only">from </span>
                  <span className="text-muted-foreground font-normal">{c.before}</span>
                  <ArrowRight className="mx-1.5 inline size-3.5" aria-hidden />
                  <span className="sr-only"> to </span>
                </>
              )}
              {c.after}
              {c.before === c.after && <span className="text-muted-foreground font-normal"> (no change)</span>}
            </dd>
          </div>
        ))}
        {address && (
          <div className="px-3 py-2">
            <dt className="text-muted-foreground">Full address</dt>
            <dd className="font-mono text-xs break-all">{address}</dd>
          </div>
        )}
      </dl>
      {action.type === "Unknown" && (
        <p className="text-warning border-t px-3 py-2">
          This app doesn&apos;t know what this does, so it won&apos;t let you approve it. It may be out of date.
        </p>
      )}
    </div>
  );
}
