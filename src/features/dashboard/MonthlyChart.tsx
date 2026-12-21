import { BarChart3, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { Card, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatMonthLong, formatMonthShort, monthsBetween } from "@/lib/dates";
import { formatMoney, fromUnits, sumAmounts, toUnits } from "@/lib/money";
import { useMonthlyTotals } from "./api";

interface Row {
  month: string;
  income: number;
  expense: number;
  incomeExact: string;
  expenseExact: string;
}

const SERIES = [
  { key: "income", label: "Income", color: "var(--color-chart-income)" },
  { key: "expense", label: "Expenses", color: "var(--color-chart-expense)" },
] as const;

function ChartTooltip({ active, payload, currency }: TooltipContentProps & { currency: string }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as Row;
  const net = fromUnits(toUnits(row.incomeExact) - toUnits(row.expenseExact));
  return (
    <div className="min-w-44 rounded-xl border border-border bg-elevated px-3 py-2.5 text-sm shadow-pop">
      <p className="mb-1.5 font-semibold">{formatMonthLong(row.month)}</p>
      {SERIES.map((s) => (
        <p key={s.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
          <span className="font-medium tabular">{formatMoney(s.key === "income" ? row.incomeExact : row.expenseExact, currency)}</span>
        </p>
      ))}
      <p className="mt-1.5 flex justify-between gap-4 border-t border-border pt-1.5">
        <span className="text-muted">Net</span>
        <span className="font-semibold tabular">{formatMoney(net, currency, { sign: "always" })}</span>
      </p>
    </div>
  );
}

/** Income vs expenses per month, base currency only (other currencies are never converted). */
export function MonthlyChart({ from, to, currency }: { from: string; to: string; currency: string }) {
  const q = useMonthlyTotals(from, to);
  const [table, setTable] = useState(false);

  const rows: Row[] = useMemo(() => {
    const data = (q.data ?? []).filter((r) => r.currency === currency);
    return monthsBetween(from, to).map((month) => {
      const hits = data.filter((r) => r.month.slice(0, 7) === month.slice(0, 7));
      const incomeExact = sumAmounts(hits.map((h) => h.income));
      const expenseExact = sumAmounts(hits.map((h) => h.expense));
      return { month, incomeExact, expenseExact, income: Number(incomeExact), expense: Number(expenseExact) };
    });
  }, [q.data, from, to, currency]);

  const otherCurrencies = [...new Set((q.data ?? []).map((r) => r.currency).filter((c) => c !== currency))];
  const empty = rows.every((r) => r.income === 0 && r.expense === 0);

  return (
    <Card className="pb-4">
      <CardHeader
        title="Income vs expenses"
        description={`${formatMonthShort(from)} – ${formatMonthLong(to)} · ${currency}`}
        action={
          <button
            type="button"
            onClick={() => setTable((t) => !t)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted hover:bg-surface hover:text-fg"
            aria-pressed={table}
          >
            {table ? <BarChart3 className="size-4" /> : <Table2 className="size-4" />}
            {table ? "Chart" : "Table"}
          </button>
        }
      />
      <div className="flex gap-4 px-5 pt-3 text-[13px] text-muted">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      {q.isPending ? (
        <Skeleton className="mx-5 mt-4 h-56" />
      ) : table ? (
        <div className="mt-3 overflow-x-auto px-5">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-[13px] text-muted">
              <tr className="border-b border-border">
                <th className="py-2 font-medium">Month</th>
                <th className="py-2 text-right font-medium">Income</th>
                <th className="py-2 text-right font-medium">Expenses</th>
                <th className="py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-b border-border last:border-0">
                  <td className="py-2">{formatMonthLong(r.month)}</td>
                  <td className="py-2 text-right">{formatMoney(r.incomeExact, currency)}</td>
                  <td className="py-2 text-right">{formatMoney(r.expenseExact, currency)}</td>
                  <td className="py-2 text-right font-medium">
                    {formatMoney(fromUnits(toUnits(r.incomeExact) - toUnits(r.expenseExact)), currency, { sign: "always" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={cn("relative mt-2 h-60 px-2", empty && "opacity-60")} role="img" aria-label={`Income and expenses by month in ${currency}. Use the Table button for exact figures.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 12, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
              <XAxis
                dataKey="month"
                tickFormatter={formatMonthShort}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                interval="preserveStartEnd"
                minTickGap={8}
              />
              <YAxis
                tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })}
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fill: "var(--color-muted)", fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: "var(--color-surface)", stroke: "none" }}
                content={(p) => <ChartTooltip {...(p as TooltipContentProps)} currency={currency} />}
                isAnimationActive={false}
              />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
          {empty && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">No income or expenses in these months yet</p>}
        </div>
      )}
      {otherCurrencies.length > 0 && (
        <p className="px-5 pt-3 text-xs text-muted">
          Only {currency} is charted. Activity in {otherCurrencies.join(", ")} isn't converted or included.
        </p>
      )}
    </Card>
  );
}
