import { Info } from "lucide-react";

/** The Stellar network only keeps events for about a week. Say so, rather than look complete. */
export function IncompleteHistory() {
  return (
    <p className="bg-muted/50 text-muted-foreground mb-4 flex items-start gap-2 rounded-lg border p-3 text-sm">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      Some older events may be missing, such as deposits and approvals. The network keeps events for about a week;
      proposals and payments are read from the contract itself.
    </p>
  );
}
