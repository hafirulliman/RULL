import { Link } from "react-router";
import { Card, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatMoney, sumAmounts, toUnits } from "@/lib/money";
import { HIDDEN_AMOUNT, useHideAmounts } from "@/lib/hideAmounts";
import { CategoryIcon } from "@/features/categories/icons";
import { useCategoryTotals } from "./api";

const TOP = 6;

/** Ranked spending by category; the tail folds into "Other". */
export function CategoryBars({ from, to, query }: { from: string; to: string; query: string }) {
  const q = useCategoryTotals(from, to, "expense");
  const rows = [...(q.data ?? [])].sort((a, b) => (toUnits(b.total) > toUnits(a.total) ? 1 : -1));
  const head = rows.slice(0, TOP);
  const tail = rows.slice(TOP);
  const items = [
    ...head.map((r) => ({ key: r.category_id ?? "none", name: r.name ?? "Uncategorised", icon: r.icon, color: r.color, total: String(r.total), id: r.category_id })),
    ...(tail.length
      ? [{ key: "other", name: `Other (${tail.length})`, icon: null, color: null, total: sumAmounts(tail.map((t) => t.total)), id: null }]
      : []),
  ];
  const max = items.reduce((m, i) => (toUnits(i.total) > m ? toUnits(i.total) : m), 0n);
  const total = sumAmounts(rows.map((r) => r.total));
  const [hidden] = useHideAmounts();

  return (
    <Card className="pb-3">
      <CardHeader title="Spending by category" description={rows.length ? `${hidden ? HIDDEN_AMOUNT : formatMoney(total)} in total` : undefined} />
      {q.isPending ? (
        <div className="space-y-3 px-5 pt-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted">No spending in this period.</p>
      ) : (
        <ul className="mt-2 px-3">
          {items.map((i) => {
            const pct = max > 0n ? Number((toUnits(i.total) * 1000n) / max) / 10 : 0;
            const share = toUnits(total) > 0n ? Math.round(Number((toUnits(i.total) * 1000n) / toUnits(total)) / 10) : 0;
            const body = (
              <>
                <CategoryIcon icon={i.icon ?? "shapes"} color={i.color ?? "#8A8A94"} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{i.name}</span>
                    <span className="shrink-0 font-semibold tabular">
                      {formatMoney(i.total)} <span className="font-normal text-muted">· {share}%</span>
                    </span>
                  </span>
                  <span className="mt-1.5 block h-2 rounded-full bg-surface">
                    <span className="block h-2 rounded-full bg-chart-expense" style={{ width: `${Math.max(pct, 2)}%` }} />
                  </span>
                </span>
              </>
            );
            return (
              <li key={i.key}>
                {i.id ? (
                  <Link
                    to={`/transactions?type=expense&category=${i.id}&${query}`}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface"
                    title={hidden ? i.name : `${i.name}: ${formatMoney(i.total)}`}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-2 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
