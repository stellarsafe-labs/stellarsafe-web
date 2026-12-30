import { Ban, CheckCheck, CircleCheck, Clock, Hourglass, OctagonAlert, Timer } from "lucide-react";
import type { Stage } from "@/lib/treasury/status";
import { cn } from "@/lib/utils";

const MAP: Record<Stage, { label: string; icon: React.ElementType; className: string }> = {
  approving: { label: "Needs approvals", icon: Clock, className: "bg-info/10 text-info border-info/20" },
  waiting: { label: "Waiting period", icon: Timer, className: "bg-info/10 text-info border-info/20" },
  ready: { label: "Ready", icon: CircleCheck, className: "bg-success/10 text-success border-success/25" },
  blocked: { label: "Blocked", icon: OctagonAlert, className: "bg-warning/10 text-warning border-warning/30" },
  expired: { label: "Expired", icon: Hourglass, className: "bg-muted text-muted-foreground border-border" },
  executed: { label: "Done", icon: CheckCheck, className: "bg-success/10 text-success border-success/25" },
  cancelled: { label: "Cancelled", icon: Ban, className: "bg-muted text-muted-foreground border-border" },
};

export function StatusBadge({ stage, className }: { stage: Stage; className?: string }) {
  const { label, icon: Icon, className: tone } = MAP[stage];
  return (
    <span
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export const stageLabel = (stage: Stage) => MAP[stage].label;
