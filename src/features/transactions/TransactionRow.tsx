import { ArrowRight, Paperclip, Repeat } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDayShort, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { AccountWithBalance } from "@/features/accounts/api";
import type { Category } from "@/features/categories/api";
import { CategoryIcon } from "@/features/categories/icons";
import type { Transaction, TransactionWithTags } from "./api";

export function TransactionRow({
  t,
  accounts,
  categories,
  onClick,
  showDate,
}: {
  t: Transaction | TransactionWithTags;
  accounts: Map<string, AccountWithBalance>;
  categories: Map<string, Category>;
  onClick?: () => void;
  showDate?: string;
}) {
  const cat = t.category_id ? categories.get(t.category_id) : undefined;
  const acc = accounts.get(t.account_id);
  const to = t.transfer_account_id ? accounts.get(t.transfer_account_id) : undefined;
  const isTransfer = t.type === "transfer";
  const excluded = cat && cat.treatment !== "normal";

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-surface focus-visible:bg-surface"
    >
      <CategoryIcon icon={cat?.icon} color={cat?.color} transfer={isTransfer} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-medium">{t.description}</span>
          {t.recurring_id && <Repeat className="size-3.5 shrink-0 text-subtle" role="img" aria-label="Recurring" />}
          {"documentCount" in t && !!t.documentCount && (
            <Paperclip className="size-3.5 shrink-0 text-subtle" role="img" aria-label={`${t.documentCount} receipt${t.documentCount === 1 ? "" : "s"} attached`} />
          )}
        </span>
        <span className="flex items-center gap-1 truncate text-[13px] text-muted">
          {isTransfer ? (
            <>
              {acc?.name ?? "Account"} <ArrowRight className="size-3 shrink-0" aria-hidden /> <span className="sr-only">to</span> {to?.name ?? "Account"}
            </>
          ) : (
            <>
              {cat?.name ?? "Uncategorised"} · {acc?.name ?? "Account"}
              {showDate && ` · ${formatDayShort(showDate)}`}
            </>
          )}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span
          className={cn(
            "block text-[15px] font-semibold tabular",
            t.type === "income" && !excluded && "text-positive",
            t.type === "expense" && !excluded && "text-negative",
            isTransfer && "text-muted",
          )}
        >
          {formatMoney(t.type === "expense" ? -t.amount : t.amount, {
            sign: t.type === "income" ? "always" : t.type === "expense" ? "auto" : "never",
          })}
        </span>
        {excluded ? (
          <span className="block text-xs text-subtle">Not in totals</span>
        ) : "time_of_day" in t && t.time_of_day ? (
          <span className="block text-xs text-subtle tabular">{formatTime(t.time_of_day)}</span>
        ) : null}
      </span>
    </button>
  );
}
