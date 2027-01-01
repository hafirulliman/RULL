import { ArrowLeftRight, Plus, Repeat, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader";
import { PeriodPicker, type PeriodChoice } from "@/components/PeriodPicker";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatDay, resolvePeriod } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { useLookups } from "@/features/finance/lookups";
import { useWs } from "@/lib/wsQuery";
import { useTransactionTotals, useTransactions, type SortKey, type TransactionFilters, type TransactionType } from "./api";
import { formatMoney, fromUnits, toUnits } from "@/lib/money";
import { TransactionRow } from "./TransactionRow";
import { useTransactionSheet } from "./TransactionSheet";

const sortLabels: Record<SortKey, string> = {
  date_desc: "Newest first",
  date_asc: "Oldest first",
  amount_desc: "Largest amount",
  amount_asc: "Smallest amount",
};

export function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const { canEdit } = useWs();
  const sheet = useTransactionSheet();
  const { accounts, categories, accountMap, categoryMap, ready } = useLookups();

  const period = (params.get("period") as PeriodChoice) ?? "all";
  const custom = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const range = period === "all" ? null : resolvePeriod(period, new Date(), custom.from ? custom : undefined);
  const type = (params.get("type") ?? "") as TransactionType | "";
  const accountId = params.get("account") ?? "";
  const categoryId = params.get("category") ?? "";
  const sort = (params.get("sort") as SortKey) ?? "date_desc";
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [showFilters, setShowFilters] = useState(!!(accountId || categoryId || type || params.get("sort")));

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  // Debounce search typing into the URL.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== search) set({ q: search || null });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const filters: TransactionFilters = {
    from: range?.from,
    to: range?.to,
    type,
    accountId,
    categoryId,
    search: params.get("q") ?? "",
    sort,
  };
  const tx = useTransactions(filters);
  const rows = useMemo(() => tx.data?.pages.flatMap((p) => p.rows) ?? [], [tx.data]);
  const count = tx.data?.pages[0]?.count ?? 0;
  const activeFilterCount = [type, accountId, categoryId].filter(Boolean).length + (sort !== "date_desc" ? 1 : 0);
  const anyFilter = activeFilterCount > 0 || !!filters.search || period !== "all";

  // Totals for everything the filters match (not only the rows loaded so far).
  const totalsQuery = useTransactionTotals(filters, anyFilter && ready);
  const totals = useMemo(() => {
    if (!totalsQuery.data) return null;
    let inc = 0n, exp = 0n, moved = 0n, skipped = 0, transfers = 0;
    for (const t of totalsQuery.data) {
      const cat = t.category_id ? categoryMap.get(t.category_id) : undefined;
      if (t.type === "transfer") {
        transfers++;
        moved += toUnits(t.amount);
      } else if (cat && cat.treatment !== "normal") skipped++;
      else if (t.type === "income") inc += toUnits(t.amount);
      else exp += toUnits(t.amount);
    }
    return { inc, exp, moved, skipped, transfers, n: totalsQuery.data.length };
  }, [totalsQuery.data, categoryMap]);

  const groups = useMemo(() => {
    if (!sort.startsWith("date")) return [{ key: "all", label: "", items: rows }];
    const out: { key: string; label: string; items: typeof rows }[] = [];
    for (const r of rows) {
      const last = out[out.length - 1];
      if (last?.key === r.date) last.items.push(r);
      else out.push({ key: r.date, label: formatDay(r.date), items: [r] });
    }
    return out;
  }, [rows, sort]);

  const filterCategories = (categories.data ?? []).filter((c) => !type || type === "transfer" || c.kind === type);

  return (
    <>
      <PageHeader
        title="Transactions"
        description={tx.isSuccess ? `${count} ${count === 1 ? "transaction" : "transactions"}` : " "}
        actions={
          <>
            <Link to="/recurring">
              <Button variant="secondary" size="sm" leftIcon={<Repeat className="size-4" />}>
                Recurring
              </Button>
            </Link>
            {canEdit && (
              <Button size="sm" className="hidden lg:inline-flex" leftIcon={<Plus className="size-4" />} onClick={() => sheet.openNew()}>
                Add
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description or notes"
              aria-label="Search transactions"
              className="h-11 w-full rounded-xl border border-border-strong bg-card pl-10 pr-3 text-[15px] placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
            />
          </div>
          <Button
            variant={showFilters ? "primary" : "secondary"}
            size="icon"
            aria-label="Filters"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
            className="relative"
          >
            <SlidersHorizontal className="size-[18px]" />
            {activeFilterCount > 0 && !showFilters && (
              <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-brand-solid text-[11px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        <PeriodPicker
          allowAll
          value={period}
          onChange={(v) => set({ period: v === "all" ? null : v, from: null, to: null })}
          from={range?.from ?? ""}
          to={range?.to ?? ""}
          onCustomChange={(from, to) => set({ period: "custom", from, to })}
        />

        {showFilters && (
          <div className="grid animate-rise grid-cols-2 gap-2 sm:grid-cols-4">
            <Select size="sm" aria-label="Type" value={type} onChange={(e) => set({ type: e.target.value || null, category: null })}>
              <option value="">All types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
              <option value="transfer">Transfers</option>
            </Select>
            <Select size="sm" aria-label="Account" value={accountId} onChange={(e) => set({ account: e.target.value || null })}>
              <option value="">All accounts</option>
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.archived_at ? " (archived)" : ""}
                </option>
              ))}
            </Select>
            <Select
              size="sm"
              aria-label="Category"
              value={categoryId}
              disabled={type === "transfer"}
              onChange={(e) => set({ category: e.target.value || null })}
            >
              <option value="">All categories</option>
              {filterCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select size="sm" aria-label="Sort" value={sort} onChange={(e) => set({ sort: e.target.value === "date_desc" ? null : e.target.value })}>
              {(Object.keys(sortLabels) as SortKey[]).map((k) => (
                <option key={k} value={k}>
                  {sortLabels[k]}
                </option>
              ))}
            </Select>
          </div>
        )}
        {anyFilter && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setParams(new URLSearchParams(), { replace: true });
            }}
            className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-fg"
          >
            <X className="size-3.5" /> Clear filters
          </button>
        )}
        {anyFilter && totals && totals.n > 0 && <FilterTotals totals={totals} type={type || undefined} />}
      </div>

      {tx.isError ? (
        <ErrorState message={friendlyError(tx.error, "Couldn't load transactions.")} onRetry={() => tx.refetch()} />
      ) : tx.isPending || !ready ? (
        <Card className="space-y-3 p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-xl" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={ArrowLeftRight}
            title={anyFilter ? "No matching transactions" : "No transactions yet"}
            description={
              anyFilter ? "Try a different search, period or filter." : "Record your first income, expense or transfer."
            }
            action={
              !anyFilter && canEdit ? (
                <Button leftIcon={<Plus className="size-4" />} onClick={() => sheet.openNew()}>
                  Add transaction
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className={cn("space-y-4 transition-opacity", tx.isFetching && !tx.isFetchingNextPage && "opacity-70")}>
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label || "Transactions"}>
              {g.label && <h2 className="mb-1 px-2 text-[13px] font-semibold text-subtle">{g.label}</h2>}
              <Card className="p-1.5">
                {g.items.map((t) => (
                  <TransactionRow
                    key={t.id}
                    t={t}
                    accounts={accountMap}
                    categories={categoryMap}
                    showDate={g.label ? undefined : t.date}
                    onClick={canEdit ? () => sheet.openEdit(t) : undefined}
                  />
                ))}
              </Card>
            </section>
          ))}
          {tx.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="secondary" loading={tx.isFetchingNextPage} onClick={() => tx.fetchNextPage()}>
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function FilterTotals({
  totals: t,
  type,
}: {
  totals: { inc: bigint; exp: bigint; moved: bigint; skipped: number; transfers: number; n: number };
  type: TransactionType | undefined;
}) {
  const line = (label: string, value: string, tone?: "positive" | "negative" | "muted", strong?: boolean) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className={cn("text-sm", strong ? "font-semibold text-fg" : "text-muted")}>{label}</span>
      <span
        className={cn(
          "tabular font-semibold",
          strong ? "text-lg" : "text-[15px]",
          tone === "positive" && "text-positive",
          tone === "negative" && "text-negative",
          tone === "muted" && "text-muted",
        )}
      >
        {value}
      </span>
    </div>
  );
  const net = t.inc - t.exp;
  const notes = [
    t.transfers > 0 && type !== "transfer" && `${t.transfers} transfer${t.transfers === 1 ? "" : "s"} between your accounts not counted`,
    t.skipped > 0 && `${t.skipped} marked "Not in totals" not counted`,
  ].filter(Boolean) as string[];
  return (
    <Card className="space-y-1.5 p-4" aria-live="polite">
      <p className="text-xs font-medium text-subtle">
        Total of {t.n} matching {t.n === 1 ? "transaction" : "transactions"}
      </p>
      {type === "expense" ? (
        line("Total spent", formatMoney(fromUnits(-t.exp)), "negative", true)
      ) : type === "income" ? (
        line("Total received", formatMoney(fromUnits(t.inc), { sign: "always" }), "positive", true)
      ) : type === "transfer" ? (
        line("Total transferred", formatMoney(fromUnits(t.moved), { sign: "never" }), "muted", true)
      ) : (
        <>
          {line("Money in", formatMoney(fromUnits(t.inc), { sign: "always" }), "positive")}
          {line("Money out", formatMoney(fromUnits(-t.exp)), t.exp ? "negative" : undefined)}
          <div className="border-t border-border pt-1.5">
            {line("Net", formatMoney(fromUnits(net), { sign: "always" }), net < 0n ? "negative" : net > 0n ? "positive" : undefined, true)}
          </div>
        </>
      )}
      {notes.length > 0 && <p className="pt-0.5 text-xs text-subtle">{notes.join(" · ")}</p>}
    </Card>
  );
}
