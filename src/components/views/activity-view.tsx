"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Download, ExternalLink, ListFilter, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PageHeader } from "@/components/shared/page-header";
import { QueryError } from "@/components/shared/query-error";
import { IncompleteHistory } from "@/components/shared/incomplete-history";
import { HISTORY_META, describeEvent, eventActor } from "@/components/features/history-describe";
import { isDemo } from "@/lib/config";
import { explorer } from "@/lib/stellar/network";
import { downloadFile, fmtIso, toCsv } from "@/lib/format";
import { useHistory, useTreasury, useTreasuryId } from "@/lib/query/hooks";
import { useNames } from "@/lib/treasury/labels";
import type { HistoryEvent } from "@/lib/treasury/records";
import { cn } from "@/lib/utils";

const CATEGORIES: Record<string, { label: string; types: HistoryEvent["type"][] }> = {
  all: { label: "Everything", types: [] },
  payments: { label: "Payments and deposits", types: ["payment_executed", "deposited", "paused"] },
  proposals: {
    label: "Proposals and approvals",
    types: [
      "proposal_created",
      "proposal_approved",
      "approval_revoked",
      "proposal_ready",
      "proposal_executed",
      "proposal_cancelled",
      "proposal_pruned",
    ],
  },
  rules: { label: "Rule changes", types: ["treasury_initialized", "config_updated", "storage_migrated"] },
};

export function ActivityView() {
  const id = useTreasuryId();
  const history = useHistory(id);
  const { data: view } = useTreasury(id);
  const names = useNames(id);
  const entries = history.data?.entries;
  const [category, setCategory] = useState("all");
  const [actor, setActor] = useState("all");
  const [limit, setLimit] = useState(50);

  const actors = useMemo(
    () => [...new Set((entries ?? []).map((e) => eventActor(e.event)).filter((a) => a !== undefined))],
    [entries],
  );

  const filtered = useMemo(() => {
    const { types } = CATEGORIES[category];
    return (entries ?? []).filter(
      ({ event }) =>
        (types.length === 0 || types.includes(event.type)) && (actor === "all" || eventActor(event) === actor),
    );
  }, [entries, category, actor]);

  const grouped = useMemo(() => {
    const out: { day: string; items: typeof filtered }[] = [];
    for (const e of filtered.slice(0, limit)) {
      const day = format(e.at, "EEEE, MMMM d, yyyy");
      const last = out.at(-1);
      if (last?.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [filtered, limit]);

  const exportCsv = () => {
    if (!view) return;
    downloadFile(
      `stellarsafe-history-${id.slice(0, 8)}.csv`,
      toCsv(
        filtered.map(({ event, ...e }) => ({
          timestamp_utc: fmtIso(e.at),
          event: event.type,
          actor: eventActor(event),
          actor_name: names.known(eventActor(event) ?? ""),
          proposal_id: "proposalId" in event.data ? event.data.proposalId.toString() : undefined,
          description: describeEvent(event, { view, names }),
          ledger: e.ledger,
          tx_hash: e.txHash,
        })),
      ),
    );
  };

  return (
    <>
      <PageHeader
        title="History"
        description="Everything that happened in this treasury, as recorded by its contract."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!view || filtered.length === 0}>
            <Download aria-hidden /> Export CSV
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ListFilter className="text-muted-foreground size-4" aria-hidden />
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-56" aria-label="Type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={actor} onValueChange={setActor}>
          <SelectTrigger className="w-56" aria-label="Member">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Anyone</SelectItem>
            {actors.map((a) => (
              <SelectItem key={a} value={a}>
                {names.address(a)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground ml-auto text-sm" aria-live="polite">
          {filtered.length} event{filtered.length === 1 ? "" : "s"}
        </span>
      </div>

      {history.data && !history.data.complete && <IncompleteHistory />}

      {history.error ? (
        <QueryError error={history.error} retry={() => history.refetch()} />
      ) : !entries || !view ? (
        <Skeleton className="h-96" />
      ) : filtered.length === 0 ? (
        <Empty className="border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ScrollText />
            </EmptyMedia>
            <EmptyTitle>No matching events</EmptyTitle>
            <EmptyDescription>Try a different filter.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-6">
          {grouped.map((g) => (
            <section key={g.day} aria-label={g.day}>
              <h2 className="text-muted-foreground mb-2 text-sm font-medium">{g.day}</h2>
              <Card className="py-0">
                <CardContent className="px-0">
                  <ol className="divide-y">
                    {g.items.map((e) => {
                      const m = HISTORY_META[e.event.type];
                      return (
                        <li key={e.id} className="flex gap-3 px-4 py-3">
                          <span
                            className={cn(
                              "bg-muted mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
                              m.tone,
                            )}
                          >
                            <m.icon className="size-3.5" aria-hidden />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm">
                              <span className="sr-only">{m.label}: </span>
                              {describeEvent(e.event, { view, names })}
                              {"proposalId" in e.event.data && (
                                <>
                                  {" "}
                                  <Link
                                    href={`/t/${id}/proposals/${e.event.data.proposalId}`}
                                    className="text-primary underline underline-offset-4"
                                  >
                                    View
                                  </Link>
                                </>
                              )}
                            </p>
                            <p className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
                              <time dateTime={fmtIso(e.at)}>{format(e.at, "HH:mm:ss")}</time>
                              {e.ledger !== undefined && <span>Ledger {e.ledger.toLocaleString()}</span>}
                              {!e.txHash ? null : isDemo ? (
                                <span className="font-mono">{e.txHash.slice(0, 12)}…</span>
                              ) : (
                                <a
                                  href={explorer.tx(e.txHash)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="hover:text-foreground inline-flex items-center gap-1 font-mono"
                                >
                                  {e.txHash.slice(0, 12)}… <ExternalLink className="size-3" aria-hidden />
                                </a>
                              )}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </CardContent>
              </Card>
            </section>
          ))}
          {filtered.length > limit && (
            <div className="text-center">
              <Button variant="outline" onClick={() => setLimit((l) => l + 50)}>
                Load older events
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
