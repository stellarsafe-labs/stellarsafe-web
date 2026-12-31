"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { unitsToNumber } from "@/lib/domain/amount";

const chartConfig = {
  outflow: { label: "Paid out", color: "var(--chart-1)" },
} satisfies ChartConfig;

/** "750", "1.5K", "12K": short, but never rounded to a different number of thousands. */
export const axisLabel = (n: number) => n.toLocaleString("en", { notation: "compact", maximumSignificantDigits: 3 });

const monthKey = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/** Single-series monthly outflow. The card title names the series, so no legend. */
export function OutflowChart({
  payments,
  symbol,
  decimals,
  now,
  months = 6,
}: {
  payments: { at: number; amount: bigint }[];
  symbol: string;
  decimals: number;
  /** Ledger time in milliseconds. */
  now: number;
  months?: number;
}) {
  const [showTable, setShowTable] = useState(false);

  const data = useMemo(() => {
    const today = new Date(now);
    const buckets: { key: string; label: string; outflow: number; payments: number }[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 15);
      buckets.push({ key: monthKey(d), label: format(d, "MMM"), outflow: 0, payments: 0 });
    }
    const byKey = new Map(buckets.map((b) => [b.key, b]));
    for (const p of payments) {
      const b = byKey.get(monthKey(p.at));
      if (b) {
        b.outflow += unitsToNumber(p.amount, decimals);
        b.payments += 1;
      }
    }
    return buckets.map((b) => ({ ...b, outflow: Math.round(b.outflow * 100) / 100 }));
  }, [payments, decimals, now, months]);

  if (data.every((d) => d.payments === 0)) {
    return <p className="text-muted-foreground py-6 text-center text-sm">No payments in the last {months} months.</p>;
  }

  const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });

  return (
    <div className="space-y-2">
      {showTable ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Payments</TableHead>
              <TableHead className="text-right">Paid out ({symbol})</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((d) => (
              <TableRow key={d.key}>
                <TableCell>{d.label}</TableCell>
                <TableCell className="tabular text-right">{d.payments}</TableCell>
                <TableCell className="tabular text-right">{fmt(d.outflow)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-56 w-full"
          role="img"
          aria-label={`Paid out per month for the last ${months} months: ${data.map((d) => `${d.label} ${fmt(d.outflow)} ${symbol}`).join(", ")}`}
        >
          <BarChart data={data} margin={{ left: 4, right: 4, top: 8 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} strokeDasharray="0" strokeOpacity={0.5} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={axisLabel} />
            <ChartTooltip
              cursor={{ fillOpacity: 0.4 }}
              content={
                <ChartTooltipContent
                  formatter={(value, _name, item) => (
                    <div className="flex w-full justify-between gap-4">
                      <span className="text-muted-foreground">
                        {(item.payload as { payments: number }).payments} payments
                      </span>
                      <span className="tabular font-mono font-medium">
                        {fmt(Number(value))} {symbol}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <Bar
              dataKey="outflow"
              fill="var(--color-outflow)"
              radius={[4, 4, 0, 0]}
              maxBarSize={40}
              // It would replay on every refresh.
              isAnimationActive={false}
            />
          </BarChart>
        </ChartContainer>
      )}
      <Button
        variant="link"
        size="xs"
        className="text-muted-foreground h-auto px-0"
        onClick={() => setShowTable((s) => !s)}
      >
        {showTable ? "Show chart" : "Show as table"}
      </Button>
    </div>
  );
}
