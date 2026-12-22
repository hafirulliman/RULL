import { ArrowDownLeft, ArrowUpRight, ChevronRight, HandCoins, Info, Landmark, Plus, Scale } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader";
import { PeriodPicker, type PeriodChoice } from "@/components/PeriodPicker";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { addMonths, parseISODate, periodLabels, resolvePeriod, startOfMonth, toISODate, type PeriodPreset } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { formatMoney, toUnits } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import { useProfile } from "@/features/account/api";
import { AccountBalance, accountIcons, useBalanceTotals } from "@/features/accounts/AccountsPage";
import { BudgetRow, budgetState } from "@/features/budgets/BudgetRow";
import { useBudgetProgress } from "@/features/budgets/api";
import { useLookups } from "@/features/finance/lookups";
import { RecurringItem } from "@/features/recurring/RecurringPage";
import { useRecurring } from "@/features/recurring/api";
import { useRecentTransactions } from "@/features/transactions/api";
import { TransactionRow } from "@/features/transactions/TransactionRow";
import { useTransactionSheet } from "@/features/transactions/TransactionSheet";
import { CategoryBars } from "./CategoryBars";
import { usePeriodSummary } from "./api";

const MonthlyChart = lazy(() => import("./MonthlyChart").then((m) => ({ default: m.MonthlyChart })));

function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function Stat({ label, value, icon, tone, hint }: { label: string; value: ReactNode; icon: ReactNode; tone?: "positive" | "negative"; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
        {icon}
        {label}
      </p>
      <p className={cn("mt-1.5 truncate text-xl font-semibold tracking-tight tabular sm:text-2xl", tone === "negative" && "text-negative")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

function SeeAll({ to, children = "See all" }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className="-my-3 inline-flex min-h-11 shrink-0 items-center gap-0.5 text-[13px] font-medium text-brand-ink hover:underline">
      {children}
      <ChevronRight className="size-4" />
    </Link>
  );
}

export function DashboardPage() {
  const profile = useProfile();
  const { workspace, canEdit } = useWs();
  const base = workspace.base_currency;
  const sheet = useTransactionSheet();
  const [params, setParams] = useSearchParams();
  const preset = ((params.get("period") as PeriodPreset | null) ?? "this_month") as PeriodPreset;
  const custom = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const period = resolvePeriod(preset, new Date(), custom.from && custom.to ? custom : undefined);
  const periodQuery = `period=custom&from=${period.from}&to=${period.to}`;

  // The chart always shows at least 6 months ending with the selected period (max 24).
  const periodStart = startOfMonth(parseISODate(period.from));
  const chartStart = addMonths(startOfMonth(parseISODate(period.to)), -5);
  let chartFrom = toISODate(chartStart < periodStart ? chartStart : periodStart);
  const floor = toISODate(addMonths(startOfMonth(parseISODate(period.to)), -23));
  if (chartFrom < floor) chartFrom = floor;

  const { accounts, accountMap, categoryMap, ready } = useLookups();
  const summary = usePeriodSummary(period.from, period.to);
  const recent = useRecentTransactions(6);
  const thisMonth = toISODate(startOfMonth(new Date()));
  const budgets = useBudgetProgress(thisMonth);
  const recurring = useRecurring();
  const totals = useBalanceTotals(accounts.data);
  const [showAllCurrencies, setShowAllCurrencies] = useState(false);

  const firstName = profile.data?.display_name.split(/\s+/)[0];
  const baseTotal = totals.find((t) => t.currency === base);
  const otherTotals = totals.filter((t) => t.currency !== base);
  const sBase = summary.data?.find((r) => r.currency === base);
  const sOthers = (summary.data ?? []).filter((r) => r.currency !== base && (Number(r.income) !== 0 || Number(r.expense) !== 0));
  const isBusiness = workspace.kind === "business";
  const activeAccounts = (accounts.data ?? []).filter((a) => !a.archived_at);
  const budgetRows = [...(budgets.data ?? [])].sort((a, b) => Number(b.percent) - Number(a.percent));
  const budgetAlerts = budgetRows.filter((b) => budgetState(b) !== "ok").length;
  const upcoming = (recurring.data ?? []).filter((r) => !r.paused && r.next_due_date).slice(0, 4);

  const setPeriod = (p: PeriodChoice, from?: string, to?: string) => {
    const next = new URLSearchParams(params);
    next.set("period", p);
    if (p === "custom") {
      next.set("from", from ?? period.from);
      next.set("to", to ?? period.to);
    } else {
      next.delete("from");
      next.delete("to");
    }
    setParams(next, { replace: true });
  };

  const header = (
    <PageHeader
      title={profile.isPending ? greeting() : `${greeting()}${firstName ? `, ${firstName}` : ""}`}
      description={workspace.name}
    />
  );

  if (accounts.isError) {
    return (
      <>
        {header}
        <ErrorState message={friendlyError(accounts.error)} onRetry={() => accounts.refetch()} />
      </>
    );
  }

  if (ready && activeAccounts.length === 0) {
    return (
      <>
        {header}
        <Card className="animate-rise">
          <EmptyState
            icon={Landmark}
            title="Start by adding an account"
            description={
              isBusiness
                ? "Add your business bank account, cash float or e-wallet with its current balance. Then record sales and expenses against it."
                : "Add your bank account, cash or e-wallet with its current balance. Every total in RULL is worked out from your accounts and the transactions you record."
            }
            action={
              canEdit && (
                <Link to="/accounts?new=1">
                  <Button leftIcon={<Plus className="size-4" />}>Add an account</Button>
                </Link>
              )
            }
          />
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      <div className="mb-4 flex items-center justify-between gap-3">
        <PeriodPicker value={preset} onChange={(p) => setPeriod(p)} from={period.from} to={period.to} onCustomChange={(f, t) => setPeriod("custom", f, t)} />
      </div>

      {/* Balance hero + period KPIs */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
        <Card className="relative overflow-hidden p-5 sm:p-6 animate-rise">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-gradient-to-br from-[#F2B33D]/30 to-brand/25 blur-2xl" />
          <div className="relative">
            <p className="text-sm font-medium text-muted">Total balance</p>
            {!ready ? (
              <Skeleton className="mt-2 h-10 w-48" />
            ) : (
              <p className={cn("mt-1 text-[2.1rem] font-semibold leading-tight tracking-tight tabular sm:text-[2.5rem]", baseTotal && toUnits(baseTotal.total) < 0n && "text-negative")}>
                {formatMoney(baseTotal?.total ?? 0, base)}
              </p>
            )}
            <p className="mt-1 text-[13px] text-muted">
              Across {activeAccounts.filter((a) => a.include_in_total && a.currency === base).length} {base} account
              {activeAccounts.filter((a) => a.include_in_total && a.currency === base).length === 1 ? "" : "s"}
              {" · "}
              <Link to="/accounts" className="font-medium text-brand-ink hover:underline">
                Accounts
              </Link>
            </p>
            {otherTotals.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {(showAllCurrencies ? otherTotals : otherTotals.slice(0, 3)).map((t) => (
                  <Badge key={t.currency} className="tabular">
                    {formatMoney(t.total, t.currency)}
                  </Badge>
                ))}
                {otherTotals.length > 3 && !showAllCurrencies && (
                  <button type="button" className="text-xs font-medium text-muted" onClick={() => setShowAllCurrencies(true)}>
                    +{otherTotals.length - 3} more
                  </button>
                )}
                <span className="text-xs text-muted">shown separately, not converted</span>
              </div>
            )}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          {summary.isError ? (
            <div className="col-span-2">
              <ErrorState message={friendlyError(summary.error)} onRetry={() => summary.refetch()} />
            </div>
          ) : summary.isPending ? (
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-card" />)
          ) : (
            <>
              <Stat label="Income" icon={<ArrowDownLeft className="size-4 text-positive" />} value={formatMoney(sBase?.income ?? 0, base)} />
              <Stat label="Expenses" icon={<ArrowUpRight className="size-4 text-negative" />} value={formatMoney(sBase?.expense ?? 0, base)} />
              <Stat
                label={isBusiness ? "Profit" : "Net"}
                icon={<Scale className="size-4 text-muted" />}
                value={formatMoney(sBase?.net ?? 0, base, { sign: "always" })}
                tone={toUnits(sBase?.net ?? 0) < 0n ? "negative" : undefined}
                hint="Income − expenses"
              />
              {isBusiness ? (
                <Stat
                  label="Owner drawings"
                  icon={<HandCoins className="size-4 text-muted" />}
                  value={formatMoney(sBase?.owner_drawings ?? 0, base)}
                  hint="Not a business expense"
                />
              ) : (
                <Stat label="Transactions" icon={<Info className="size-4 text-muted" />} value={String(sBase?.transaction_count ?? 0)} hint={periodLabels[preset]} />
              )}
            </>
          )}
        </div>
      </div>

      {sOthers.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
          <Info className="mt-px size-3.5 shrink-0" />
          <span>
            Figures above are {base} only. Also this period:{" "}
            {sOthers.map((r, i) => (
              <span key={r.currency} className="tabular">
                {i > 0 && "; "}
                {r.currency} income {formatMoney(r.income, r.currency)}, expenses {formatMoney(r.expense, r.currency)}
              </span>
            ))}
            . Currencies are never converted automatically.
          </span>
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <Suspense fallback={<Skeleton className="h-[340px] rounded-card" />}>
          <MonthlyChart from={chartFrom} to={period.to} currency={base} />
        </Suspense>
        <CategoryBars from={period.from} to={period.to} currency={base} query={periodQuery} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <Card className="pb-2">
          <CardHeader title="Recent transactions" action={<SeeAll to="/transactions" />} />
          {recent.isPending || !ready ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : recent.isError ? (
            <div className="p-5">
              <ErrorState message={friendlyError(recent.error)} onRetry={() => recent.refetch()} />
            </div>
          ) : recent.data.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nothing recorded yet. Tap + to add your first transaction.</p>
          ) : (
            <div className="mt-1 px-3">
              {recent.data.map((t) => (
                <TransactionRow
                  key={t.id}
                  t={t}
                  accounts={accountMap}
                  categories={categoryMap}
                  showDate={t.date}
                  onClick={canEdit ? () => sheet.openEdit(t) : undefined}
                />
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="pb-3">
            <CardHeader
              title="Budgets this month"
              description={budgetAlerts ? `${budgetAlerts} need attention` : undefined}
              action={<SeeAll to="/budgets">{budgetRows.length ? "See all" : "Set up"}</SeeAll>}
            />
            {budgets.isPending ? (
              <Skeleton className="mx-5 mt-4 h-16" />
            ) : budgetRows.length === 0 ? (
              <p className="px-5 pb-2 pt-3 text-sm text-muted">Set a monthly limit to see how much you have left.</p>
            ) : (
              <div className="mt-1 px-4">
                {budgetRows.slice(0, 3).map((b) => (
                  <BudgetRow key={b.budget_id} b={b} compact />
                ))}
              </div>
            )}
          </Card>

          <Card className="pb-2">
            <CardHeader title="Upcoming" action={<SeeAll to="/recurring">{upcoming.length ? "See all" : "Add"}</SeeAll>} />
            {recurring.isPending ? (
              <Skeleton className="mx-5 mt-4 h-14" />
            ) : upcoming.length === 0 ? (
              <p className="px-5 pb-3 pt-3 text-sm text-muted">Add bills, salary and subscriptions to see what's coming up.</p>
            ) : (
              <div className="mt-1 divide-y divide-border px-3">
                {upcoming.map((r) => (
                  <RecurringItem key={r.id} r={r} compact />
                ))}
              </div>
            )}
          </Card>

          <Card className="pb-2">
            <CardHeader title="Accounts" action={<SeeAll to="/accounts" />} />
            <ul className="mt-1 px-3">
              {activeAccounts.slice(0, 5).map((a) => {
                const Icon = accountIcons[a.type];
                return (
                  <li key={a.id}>
                    <Link to={`/transactions?account=${a.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-muted">
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                      <AccountBalance a={a} className="text-sm" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
