import { BarChart3, Coins, Download, FileSpreadsheet, FileText, Info, Sheet } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { PeriodPicker, type PeriodChoice } from "@/components/PeriodPicker";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { resolvePeriod, type PeriodPreset } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { useWs } from "@/lib/wsQuery";
import { useLookups } from "@/features/finance/lookups";
import {
  fetchLedger,
  logExport,
  useAccountActivity,
  useExchangeRates,
  useLedgerPreview,
  useReportLines,
  useReportMonthly,
  type ExportFormat,
  type ReportKind,
} from "./api";
import {
  buildCashFlow,
  buildLedger,
  buildMonthly,
  buildProfitLoss,
  periodText,
  previousPeriod,
  ratesAsOf,
  type CurrencyChoice,
  type ReportDoc,
} from "./model";
import { ReportTable } from "./ReportTable";

const MonthlyChart = lazy(() => import("@/features/dashboard/MonthlyChart").then((m) => ({ default: m.MonthlyChart })));

const KINDS: ReportKind[] = ["profit_loss", "cash_flow", "monthly", "transactions"];

export function ReportsPage() {
  const { wsId, workspace } = useWs();
  const business = workspace.kind === "business";
  const base = workspace.base_currency;
  const [params, setParams] = useSearchParams();
  const kind = (KINDS.includes(params.get("report") as ReportKind) ? params.get("report") : "profit_loss") as ReportKind;
  const preset = (params.get("period") ?? "this_year") as PeriodPreset;
  const custom = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const period = resolvePeriod(preset, new Date(), custom.from && custom.to ? custom : undefined);
  const compare = params.get("compare") !== "0";
  const curParam = params.get("cur") ?? base;

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const { accounts, accountMap, categoryMap } = useLookups();
  const rates = useExchangeRates();
  const prev = previousPeriod(period.from, period.to);

  const lines = useReportLines(period.from, period.to, kind === "profit_loss");
  const prevLines = useReportLines(prev.from, prev.to, kind === "profit_loss" && compare);
  const activity = useAccountActivity(period.from, period.to, kind === "cash_flow");
  const monthly = useReportMonthly(period.from, period.to, kind === "monthly");
  const ledger = useLedgerPreview(period.from, period.to, kind === "transactions");

  // Currencies: those of the workspace's accounts, base first. Nothing is converted
  // unless the user picks the combined view, which needs rates they entered.
  const currencies = useMemo(() => {
    const others = new Set((accounts.data ?? []).map((a) => a.currency));
    others.delete(base);
    return [base, ...[...others].sort()];
  }, [accounts.data, base]);
  const ratedCurrencies = useMemo(() => [...ratesAsOf(rates.data ?? [], period.to).keys()].filter((c) => currencies.includes(c)), [rates.data, period.to, currencies]);
  const canCombine = kind !== "transactions" && currencies.length > 1 && ratedCurrencies.length > 0;
  const combined = curParam === "combined" && canCombine;
  const single = currencies.includes(curParam) ? curParam : base;
  const choice: CurrencyChoice = useMemo(() => (combined ? { mode: "combined", base } : { mode: "single", currency: single }), [combined, base, single]);

  const names = useMemo(
    () => ({
      accountName: (id: string | null) => (id ? (accountMap.get(id)?.name ?? "Unknown account") : ""),
      accountCurrency: (id: string | null) => (id ? accountMap.get(id)?.currency : undefined),
      categoryName: (id: string | null) => (id ? (categoryMap.get(id)?.name ?? "Unknown category") : "Uncategorised"),
    }),
    [accountMap, categoryMap],
  );

  const active = { profit_loss: lines, cash_flow: activity, monthly, transactions: ledger }[kind];
  const doc: ReportDoc | null = useMemo(() => {
    const common = { workspace: workspace.name, from: period.from, to: period.to };
    switch (kind) {
      case "profit_loss":
        if (!lines.data || (compare && !prevLines.data)) return null;
        return buildProfitLoss({ ...common, business, lines: lines.data, previous: compare ? prevLines.data : undefined, choice, rates: rates.data ?? [] });
      case "cash_flow":
        return activity.data ? buildCashFlow({ ...common, accounts: activity.data, choice, rates: rates.data ?? [] }) : null;
      case "monthly":
        return monthly.data ? buildMonthly({ ...common, business, monthly: monthly.data, choice, rates: rates.data ?? [] }) : null;
      case "transactions":
        return ledger.data ? buildLedger({ ...common, baseCurrency: base, ledger: ledger.data.rows, total: ledger.data.total, ...names }) : null;
    }
  }, [kind, lines.data, prevLines.data, activity.data, monthly.data, ledger.data, rates.data, compare, choice, names, workspace.name, period.from, period.to, business, base]);

  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  async function runExport(format: ExportFormat) {
    if (!doc) return;
    setExporting(format);
    try {
      let full = doc;
      if (kind === "transactions") {
        const all = await fetchLedger(wsId, period.from, period.to);
        full = buildLedger({ workspace: workspace.name, from: period.from, to: period.to, baseCurrency: base, ledger: all.rows, total: all.total, ...names });
      }
      const { buildExport, deliverFile } = await import("./export");
      const file = await buildExport(full, format);
      const outcome = await deliverFile(file);
      if (outcome === "cancelled") return;
      setExportOpen(false);
      toast.success(`${format.toUpperCase()} ready`, { description: file.name });
      // Recorded in the activity log (report type, format and dates only — never amounts).
      logExport(wsId, kind, format, period.from, period.to).catch(() => toast.warning("Exported, but the export couldn't be recorded in the activity log."));
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't create the export."));
    } finally {
      setExporting(null);
    }
  }

  const kindLabel: Record<ReportKind, string> = {
    profit_loss: business ? "Profit & loss" : "Income statement",
    cash_flow: "Cash flow",
    monthly: "Monthly",
    transactions: "Transactions",
  };

  const empty =
    doc &&
    ((kind === "transactions" && doc.rows.length === 0) ||
      (kind === "profit_loss" && (lines.data ?? []).length === 0 && (prevLines.data ?? []).length === 0));

  return (
    <>
      <PageHeader
        title="Reports"
        description="Calculated from your records. Transfers between your own accounts never count as income or expenses."
        actions={
          <Button leftIcon={<Download className="size-4" />} onClick={() => setExportOpen(true)} disabled={!doc}>
            Export
          </Button>
        }
      />

      <div role="radiogroup" aria-label="Report" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => set({ report: k === "profit_loss" ? null : k })}
            className={cn(
              "h-10 shrink-0 rounded-xl border px-4 text-sm font-semibold transition-colors",
              kind === k ? "border-brand bg-brand-soft text-brand-ink" : "border-border-strong bg-card text-muted hover:text-fg",
            )}
          >
            {kindLabel[k]}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodPicker
          value={preset}
          onChange={(v: PeriodChoice) => set(v === "custom" ? { period: "custom", from: period.from, to: period.to } : { period: v === "this_year" ? null : v, from: null, to: null })}
          from={period.from}
          to={period.to}
          onCustomChange={(from, to) => set({ period: "custom", from, to })}
        />
        {kind !== "transactions" && currencies.length > 1 && (
          <Select size="sm" aria-label="Currency" value={choice.mode === "combined" ? "combined" : choice.currency} onChange={(e) => set({ cur: e.target.value === base ? null : e.target.value })}>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c} only
              </option>
            ))}
            {canCombine && <option value="combined">All in {base} (your rates)</option>}
          </Select>
        )}
        {kind !== "transactions" && currencies.length > 1 && (
          <Link to="/settings/exchange-rates" className="inline-flex h-10 items-center gap-1.5 px-1 text-[13px] font-medium text-brand-ink hover:underline">
            <Coins className="size-4" /> Exchange rates
          </Link>
        )}
      </div>

      {kind === "profit_loss" && (
        <div className="mb-4 max-w-md">
          <Toggle checked={compare} onChange={(v) => set({ compare: v ? null : "0" })} label="Compare with the previous period" description={periodText(prev.from, prev.to)} />
        </div>
      )}

      {kind === "monthly" && choice.mode === "single" && (
        <Suspense fallback={<Skeleton className="mb-4 h-72 w-full rounded-card" />}>
          <div className="mb-4">
            <MonthlyChart from={period.from} to={period.to} currency={choice.currency} />
          </div>
        </Suspense>
      )}

      {active.isError ? (
        <ErrorState message={friendlyError(active.error)} onRetry={() => active.refetch()} />
      ) : !doc ? (
        <Card className="space-y-3 p-5" aria-busy="true">
          <Skeleton className="h-6 w-48" />
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </Card>
      ) : empty ? (
        <Card>
          <EmptyState icon={BarChart3} title="Nothing recorded in this period" description="Pick another period, or add transactions and they'll appear here." />
        </Card>
      ) : (
        <Card className={cn("transition-opacity", active.isPlaceholderData && "opacity-60")} data-testid="report">
          <CardBody>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">{doc.title}</h2>
                <p className="text-sm text-muted">
                  {doc.workspace} · {periodText(doc.from, doc.to)}
                </p>
              </div>
              {kind !== "transactions" && (
                <p className="text-sm font-medium text-muted">{choice.mode === "combined" ? `All in ${base}, converted with your rates` : `Amounts in ${doc.currency}`}</p>
              )}
            </div>
            <ReportTable doc={doc} />
            {doc.truncated && (
              <p className="mt-4 rounded-xl bg-surface px-3 py-2 text-sm text-muted">
                Showing the first {doc.truncated.shown} of {doc.truncated.total} transactions. Exports include all of them.
              </p>
            )}
            <ul className="mt-5 space-y-1.5 border-t border-border pt-4 text-[13px] leading-relaxed text-muted" aria-label="Notes">
              {doc.notes.map((n) => (
                <li key={n} className="flex gap-2">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  <span>{n}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Dialog open={exportOpen} onClose={() => !exporting && setExportOpen(false)} title={`Export ${doc?.title.toLowerCase() ?? "report"}`} description={doc ? `${periodText(doc.from, doc.to)}${kind === "transactions" ? "" : ` · ${doc.currency}`}` : undefined}>
        <div className="grid gap-2">
          {(
            [
              { f: "pdf", icon: FileText, label: "PDF", hint: "To print, keep or send to your accountant" },
              { f: "xlsx", icon: FileSpreadsheet, label: "Excel (.xlsx)", hint: "Formatted, with real numbers you can add up" },
              { f: "csv", icon: Sheet, label: "CSV", hint: "Plain data for any spreadsheet or accounting app" },
            ] as const
          ).map(({ f, icon: Icon, label, hint }) => (
            <button
              key={f}
              type="button"
              disabled={!!exporting}
              onClick={() => runExport(f)}
              className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-left hover:bg-surface disabled:opacity-60"
            >
              <Icon className="size-5 text-brand" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{label}</span>
                <span className="block text-[13px] text-muted">{hint}</span>
              </span>
              {exporting === f && <span className="text-sm text-muted">Preparing…</span>}
            </button>
          ))}
          <p className="pt-1 text-xs text-muted">Files are made on this device. RULL records that an export happened (type and dates), never the amounts.</p>
        </div>
      </Dialog>
    </>
  );
}
