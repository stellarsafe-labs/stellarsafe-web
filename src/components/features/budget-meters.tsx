import { TriangleAlert } from "lucide-react";
import { budgetWindow } from "@stellarsafe/sdk";
import type { TreasuryBudget, TreasuryView } from "@/lib/contract/gateway";
import { fmtDate } from "@/lib/format";
import { money, per } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { cn } from "@/lib/utils";

interface Props {
  view: TreasuryView;
  names: Names;
  /** Buttons next to each budget. */
  actions?: (budget: TreasuryBudget) => React.ReactNode;
}

export function BudgetMeters({ view, names, actions }: Props) {
  return (
    <div className="space-y-4">
      {view.budgets.length === 0 && <p className="text-muted-foreground text-sm">No budgets found.</p>}
      <ul className="space-y-5">
        {view.budgets.map((b) => {
          const used = b.limit > 0n ? Number((b.spent * 1000n) / b.limit) / 10 : 0;
          const near = used >= 80;
          const name = names.department(b.department);
          const resets = b.period.type !== "Unknown" && Number(budgetWindow(b.period, view.ledgerTime).end) * 1000;
          return (
            <li key={`${b.department}:${b.token}`} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
                <span className="font-medium">{name}</span>
                <span className="text-muted-foreground tabular flex items-center gap-1">
                  {money(view, b.token, b.limit)} {per(b.period)}
                  {actions?.(b)}
                </span>
              </div>
              <div
                role="meter"
                aria-label={`${name} budget used`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(used))}
                aria-valuetext={`${Math.round(used)}% used, ${money(view, b.token, b.remaining)} left`}
                className="bg-muted h-2 overflow-hidden rounded-full"
              >
                <div
                  className={cn("h-full rounded-full transition-[width]", near ? "bg-warning" : "bg-primary")}
                  style={{ width: `${Math.min(100, used)}%` }}
                />
              </div>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-xs">
                {near && <TriangleAlert className="text-warning size-3" aria-hidden />}
                <span className={cn("tabular", near && "text-warning font-medium")}>
                  {money(view, b.token, b.remaining)} left
                </span>
                {resets && <span>· starts again {fmtDate(resets)}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      {!view.listsComplete && (
        <p className="text-muted-foreground text-xs">
          The contract can&apos;t list its budgets. These are the ones its proposals mention, so there may be more.
        </p>
      )}
    </div>
  );
}
