import { AlertTriangle, CircleAlert } from "lucide-react";
import { Meter } from "@/components/ui/Meter";
import { cn } from "@/lib/cn";
import { formatMoney, toUnits } from "@/lib/money";
import { CategoryIcon } from "@/features/categories/icons";
import type { Database } from "@/lib/database.types";

export type BudgetProgress = Database["public"]["Functions"]["budget_progress"]["Returns"][number];

export function budgetState(b: BudgetProgress): "ok" | "warn" | "over" {
  if (toUnits(b.spent) > toUnits(b.amount)) return "over";
  return b.percent >= b.alert_percent ? "warn" : "ok";
}

export function BudgetRow({ b, onClick, compact }: { b: BudgetProgress; onClick?: () => void; compact?: boolean }) {
  const state = budgetState(b);
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn("block w-full rounded-2xl text-left", onClick && "hover:bg-surface", compact ? "px-1 py-2" : "px-2 py-3")}
    >
      <div className="mb-2 flex items-center gap-3">
        {!compact && <CategoryIcon icon={b.category_id ? b.icon : "wallet"} color={b.category_id ? b.color : "#E45D29"} className="size-9" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{b.category_name}</span>
          <span className="block text-[13px] text-muted tabular">
            {formatMoney(b.spent, b.currency)} of {formatMoney(b.amount, b.currency)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {state === "over" ? (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-negative">
              <CircleAlert className="size-4" /> {formatMoney(-b.remaining, b.currency)} over
            </span>
          ) : (
            <span className={cn("inline-flex items-center gap-1 text-sm font-semibold", state === "warn" ? "text-warning" : "text-fg")}>
              {state === "warn" && <AlertTriangle className="size-4" />}
              {formatMoney(b.remaining, b.currency)} left
            </span>
          )}
        </span>
      </div>
      <Meter percent={Number(b.percent)} alertPercent={b.alert_percent} label={`${b.category_name}: ${b.percent}% used`} />
    </Wrapper>
  );
}
