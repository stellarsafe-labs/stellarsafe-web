import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function StepNav({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <nav aria-label="Progress" className="mb-6">
      <p className="mb-2 text-sm sm:hidden" aria-hidden>
        Step {current + 1} of {steps.length}: <span className="font-medium">{steps[current]}</span>
      </p>
      <ol className="flex gap-1.5 sm:gap-3">
        {steps.map((label, i) => (
          <li
            key={label}
            aria-current={i === current ? "step" : undefined}
            className={cn("flex-1 border-t-4 pt-2 text-sm", i <= current ? "border-primary" : "border-border")}
          >
            <span
              className={cn(
                "sr-only items-center gap-1 sm:not-sr-only sm:flex",
                i === current ? "font-medium" : "text-muted-foreground",
              )}
            >
              {label}
              {i < current && <Check className="text-primary size-3.5" aria-label="done" />}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
