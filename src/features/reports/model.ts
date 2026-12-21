/**
 * Report builders. Pure functions: database rows in, a generic ReportDoc out.
 * The screen, CSV, Excel and PDF all render the SAME ReportDoc, so an export
 * can never show different numbers from what you saw on screen.
 *
 * Amounts stay decimal strings and are added with BigInt (see lib/money).
 * Nothing is converted between currencies unless the user picked "combined"
 * AND entered a rate; every rate used is listed in the notes.
 */
import { addDaysISO, formatDate, formatMonthLong, monthsBetween, parseISODate, toISODate } from "@/lib/dates";
import { convertAmount, fromUnits, toUnits } from "@/lib/money";
import type { AccountActivity, ExchangeRate, LedgerRow, MonthlyTotal, ReportKind, ReportLine } from "./api";

export type ColumnKind = "text" | "money" | "percent" | "int" | "date";
export interface ReportColumn {
  label: string;
  kind: ColumnKind;
  /** Narrow columns in PDF/Excel. */
  width?: number;
}
export type RowStyle = "heading" | "subtotal" | "total" | "muted";
export interface ReportRow {
  /** One cell per column. Money = decimal string, percent = "12.3", int = "4", date = ISO. */
  cells: (string | null)[];
  style?: RowStyle;
  indent?: boolean;
  /** Currency for the money cells of this row (ledger rows differ). */
  currency?: string;
  /** Per-cell currency override, by column index (e.g. a transfer's received amount). */
  cellCurrency?: Record<number, string>;
}

/** The currency a money cell is in. */
export const cellCurrency = (doc: Pick<ReportDoc, "currency">, row: ReportRow, i: number) => row.cellCurrency?.[i] ?? row.currency ?? doc.currency;
export interface ReportDoc {
  kind: ReportKind;
  title: string;
  workspace: string;
  from: string;
  to: string;
  /** Currency of money cells unless a row says otherwise. */
  currency: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  notes: string[];
  /** Rows not shown on screen (ledger preview). */
  truncated?: { shown: number; total: number };
}

export type CurrencyChoice = { mode: "single"; currency: string } | { mode: "combined"; base: string };

/* ------------------------------------------------------------------ helpers */

const add = (a: string, b: string) => fromUnits(toUnits(a) + toUnits(b));
const sub = (a: string, b: string) => fromUnits(toUnits(a) - toUnits(b));
const isZero = (a: string | number) => toUnits(a) === 0n;
const dec = (v: number | string | null | undefined) => fromUnits(toUnits(v ?? 0));

/** part / whole as a percentage with one decimal ("12.3"); null when whole is 0. */
export function percentOf(part: string, whole: string): string | null {
  const w = toUnits(whole);
  if (w === 0n) return null;
  const p = toUnits(part) * 1000n;
  const neg = (p < 0n) !== (w < 0n);
  const absP = p < 0n ? -p : p;
  const absW = w < 0n ? -w : w;
  const q = (absP * 2n + absW) / (absW * 2n); // round half up, tenths of a percent
  const s = `${q / 10n}.${q % 10n}`;
  return neg && q !== 0n ? `-${s}` : s;
}

export function periodText(from: string, to: string): string {
  return `${formatDate(from)} – ${formatDate(to)}`;
}

/**
 * The period of the same length just before [from, to]. Whole months shift by
 * whole months (this year → last year); anything else shifts by days.
 */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const f = parseISODate(from);
  const t = parseISODate(to);
  const lastOfMonth = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() === t.getDate();
  if (f.getDate() === 1 && lastOfMonth) {
    const months = monthsBetween(from, to).length;
    const pf = new Date(f.getFullYear(), f.getMonth() - months, 1);
    const pt = new Date(f.getFullYear(), f.getMonth(), 0);
    return { from: toISODate(pf), to: toISODate(pt) };
  }
  const days = Math.round((t.getTime() - f.getTime()) / 86_400_000) + 1;
  return { from: addDaysISO(from, -days), to: addDaysISO(from, -1) };
}

/** The latest rate per currency on or before `asOf`. */
export function ratesAsOf(rates: ExchangeRate[], asOf: string): Map<string, ExchangeRate> {
  const out = new Map<string, ExchangeRate>();
  for (const r of rates) {
    if (r.effective_date > asOf) continue;
    const cur = out.get(r.currency);
    if (!cur || r.effective_date > cur.effective_date) out.set(r.currency, r);
  }
  return out;
}

const rateString = (r: ExchangeRate) => trimDecimal(r.rate.toFixed(10));

/**
 * Decides how one amount in `currency` contributes to the report.
 * Returns the amount in the report currency, or null when it must be left out.
 */
function makeConverter(choice: CurrencyChoice, rates: Map<string, ExchangeRate>) {
  const used = new Map<string, ExchangeRate>();
  const missing = new Set<string>();
  const convert = (amount: number | string, currency: string): string | null => {
    if (choice.mode === "single") return currency === choice.currency ? dec(amount) : null;
    if (currency === choice.base) return dec(amount);
    const r = rates.get(currency);
    if (!r) {
      if (!isZero(amount)) missing.add(currency);
      return null;
    }
    used.set(currency, r);
    return convertAmount(amount, rateString(r));
  };
  return { convert, used, missing };
}

function conversionNotes(choice: CurrencyChoice, conv: ReturnType<typeof makeConverter>, label = ""): string[] {
  if (choice.mode === "single") return [];
  const notes: string[] = [];
  const used = [...conv.used.values()].sort((a, b) => a.currency.localeCompare(b.currency));
  if (used.length) {
    notes.push(
      `${label}Converted to ${choice.base} with rates you entered: ` +
        used.map((r) => `1 ${r.currency} = ${rateString(r)} ${choice.base} (from ${formatDate(r.effective_date)})`).join("; ") +
        ".",
    );
  }
  if (conv.missing.size) {
    notes.push(`${label}Not included because no rate was entered on or before the period end: ${[...conv.missing].sort().join(", ")}.`);
  }
  return notes;
}

export function reportCurrency(choice: CurrencyChoice): string {
  return choice.mode === "single" ? choice.currency : choice.base;
}

/* -------------------------------------------------------- profit and loss */

interface Agg {
  key: string;
  name: string;
  type: ReportLine["type"];
  treatment: ReportLine["treatment"];
  total: string;
  count: number;
}

function aggregate(lines: ReportLine[], convert: (a: number, c: string) => string | null): Map<string, Agg> {
  const out = new Map<string, Agg>();
  for (const l of lines) {
    const v = convert(l.total, l.currency);
    if (v === null) continue;
    const key = `${l.type}|${l.treatment}|${l.category_id ?? "none"}`;
    const cur = out.get(key);
    if (cur) {
      cur.total = add(cur.total, v);
      cur.count += l.transaction_count;
    } else out.set(key, { key, name: l.name, type: l.type, treatment: l.treatment, total: v, count: l.transaction_count });
  }
  return out;
}

export function buildProfitLoss(input: {
  business: boolean;
  workspace: string;
  from: string;
  to: string;
  lines: ReportLine[];
  previous: ReportLine[] | undefined;
  choice: CurrencyChoice;
  rates: ExchangeRate[];
}): ReportDoc {
  const { business, choice } = input;
  const prev = previousPeriod(input.from, input.to);
  const conv = makeConverter(choice, ratesAsOf(input.rates, input.to));
  const prevConv = makeConverter(choice, ratesAsOf(input.rates, prev.to));
  const now = aggregate(input.lines, conv.convert);
  const before = aggregate(input.previous ?? [], prevConv.convert);
  const hasPrev = !!input.previous;

  const columns: ReportColumn[] = [
    { label: business ? "Account" : "Category", kind: "text", width: 3 },
    { label: "This period", kind: "money" },
    ...(hasPrev ? [{ label: "Previous period", kind: "money" as const }] : []),
    { label: "% of section", kind: "percent", width: 0.8 },
  ];
  const rows: ReportRow[] = [];
  const row = (label: string, value: string, prevValue: string | null, pct: string | null, style?: RowStyle, indent?: boolean): ReportRow => ({
    cells: [label, value, ...(hasPrev ? [prevValue] : []), pct],
    style,
    indent,
  });
  const heading = (label: string) => rows.push({ cells: [label, null, ...(hasPrev ? [null] : []), null], style: "heading" });

  const section = (filter: (a: Agg) => boolean) => {
    const keys = new Set([...now.values(), ...before.values()].filter(filter).map((a) => a.key));
    const items = [...keys]
      .map((k) => ({ k, name: now.get(k)?.name ?? before.get(k)?.name ?? "", cur: now.get(k)?.total ?? "0", prv: before.get(k)?.total ?? "0" }))
      .sort((a, b) => Number(toUnits(b.cur) - toUnits(a.cur)) || a.name.localeCompare(b.name));
    const total = items.reduce((s, i) => add(s, i.cur), "0");
    const prevTotal = items.reduce((s, i) => add(s, i.prv), "0");
    return { items, total, prevTotal };
  };

  const income = section((a) => a.type === "income" && a.treatment === "normal");
  const expense = section((a) => a.type === "expense" && a.treatment === "normal");

  heading(business ? "Revenue" : "Income");
  for (const i of income.items) rows.push(row(i.name, i.cur, i.prv, percentOf(i.cur, income.total), undefined, true));
  if (!income.items.length) rows.push(row("No income in this period", "0", "0", null, "muted", true));
  rows.push(row(business ? "Total revenue" : "Total income", income.total, income.prevTotal, null, "subtotal"));

  heading("Expenses");
  for (const i of expense.items) rows.push(row(i.name, i.cur, i.prv, percentOf(i.cur, expense.total), undefined, true));
  if (!expense.items.length) rows.push(row("No expenses in this period", "0", "0", null, "muted", true));
  rows.push(row("Total expenses", expense.total, expense.prevTotal, null, "subtotal"));

  const net = sub(income.total, expense.total);
  const prevNet = sub(income.prevTotal, expense.prevTotal);
  const netLabel = business ? (toUnits(net) < 0n ? "Net loss" : "Net profit") : "Net savings";
  rows.push(row(netLabel, net, prevNet, percentOf(net, income.total), "total"));

  const owner = section((a) => a.treatment === "owner_contribution" || a.treatment === "owner_drawing");
  if (owner.items.length) {
    heading("Owner movements (not part of profit)");
    for (const i of owner.items) rows.push(row(i.name, i.cur, i.prv, null, undefined, true));
  }
  const excluded = section((a) => a.treatment === "excluded");
  if (excluded.items.length) {
    heading("Not counted in totals");
    for (const k of [...new Set([...now.values(), ...before.values()].filter((a) => a.treatment === "excluded").map((a) => a.key))]) {
      const a = now.get(k) ?? before.get(k)!;
      const label = `${a.name} (${a.type === "income" ? "money in" : "money out"})`;
      rows.push(row(label, now.get(k)?.total ?? "0", before.get(k)?.total ?? "0", null, "muted", true));
    }
  }

  const notes = [
    "Transfers between your own accounts are not income or expenses and are left out.",
    ...(owner.items.length
      ? [
          business
            ? "Owner contributions and drawings move money between you and the business. They are shown separately and do not change profit."
            : "Owner movements are shown separately and do not change net savings.",
        ]
      : []),
    ...(hasPrev ? [`Previous period: ${periodText(prev.from, prev.to)}.`] : []),
    ...conversionNotes(choice, conv),
    ...(hasPrev ? conversionNotes(choice, prevConv, "Previous period: ") : []),
    ...singleCurrencyNote(choice, [...input.lines, ...(input.previous ?? [])].map((l) => l.currency)),
  ];

  return {
    kind: "profit_loss",
    title: business ? "Profit and loss" : "Income statement",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    currency: reportCurrency(choice),
    columns,
    rows,
    notes,
  };
}

function singleCurrencyNote(choice: CurrencyChoice, currencies: string[]): string[] {
  if (choice.mode !== "single") return [];
  const others = [...new Set(currencies)].filter((c) => c !== choice.currency).sort();
  return others.length ? [`Only ${choice.currency} amounts are shown. ${others.join(", ")} amounts are reported separately and are not converted.`] : [];
}

/* --------------------------------------------------------------- cash flow */

export function buildCashFlow(input: {
  workspace: string;
  from: string;
  to: string;
  accounts: AccountActivity[];
  choice: CurrencyChoice;
  rates: ExchangeRate[];
}): ReportDoc {
  const { choice } = input;
  const conv = makeConverter(choice, ratesAsOf(input.rates, input.to));
  const columns: ReportColumn[] = [
    { label: "Account", kind: "text", width: 2.2 },
    { label: "Opening", kind: "money" },
    { label: "Money in", kind: "money" },
    { label: "Money out", kind: "money" },
    { label: "Transfers in", kind: "money" },
    { label: "Transfers out", kind: "money" },
    { label: "Closing", kind: "money" },
  ];
  const fields = ["opening", "money_in", "money_out", "transfers_in", "transfers_out", "closing"] as const;
  const totals = fields.map(() => "0");
  const rows: ReportRow[] = [];
  const list = input.accounts
    .filter((a) => !(a.archived && a.transaction_count === 0 && isZero(a.opening) && isZero(a.closing)))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
  for (const a of list) {
    const values = fields.map((f) => conv.convert(a[f], a.currency));
    if (values.some((v) => v === null)) continue;
    values.forEach((v, i) => (totals[i] = add(totals[i]!, v!)));
    const label = `${a.name}${a.archived ? " (archived)" : ""}${choice.mode === "combined" && a.currency !== choice.base ? ` · ${a.currency}` : ""}`;
    rows.push({ cells: [label, ...values] });
  }
  if (!rows.length) rows.push({ cells: ["No accounts in this currency", ...fields.map(() => "0")], style: "muted" });
  rows.push({ cells: ["Total", ...totals], style: "total" });
  const change = sub(totals[5]!, totals[0]!);

  return {
    kind: "cash_flow",
    title: "Cash flow",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    currency: reportCurrency(choice),
    columns,
    rows,
    notes: [
      `Net change in balances: ${change.startsWith("-") ? "" : "+"}${trimDecimal(change)} ${reportCurrency(choice)}.`,
      "Money in and money out include every income and expense, including owner movements and categories you excluded from totals. Transfers between your accounts are shown separately.",
      "Opening balance = the account's starting balance plus everything recorded before the period.",
      ...conversionNotes(choice, conv),
      ...singleCurrencyNote(choice, input.accounts.map((a) => a.currency)),
    ],
  };
}

function trimDecimal(v: string): string {
  return v.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/* ----------------------------------------------------------------- monthly */

export function buildMonthly(input: {
  business: boolean;
  workspace: string;
  from: string;
  to: string;
  monthly: MonthlyTotal[];
  choice: CurrencyChoice;
  rates: ExchangeRate[];
}): ReportDoc {
  const { choice, business } = input;
  const conv = makeConverter(choice, ratesAsOf(input.rates, input.to));
  const rows: ReportRow[] = [];
  let ti = "0";
  let te = "0";
  for (const month of monthsBetween(input.from, input.to)) {
    let inc = "0";
    let exp = "0";
    for (const m of input.monthly) {
      if (m.month.slice(0, 7) !== month.slice(0, 7)) continue;
      const i = conv.convert(m.income, m.currency);
      const e = conv.convert(m.expense, m.currency);
      if (i !== null) inc = add(inc, i);
      if (e !== null) exp = add(exp, e);
    }
    ti = add(ti, inc);
    te = add(te, exp);
    const net = sub(inc, exp);
    rows.push({ cells: [formatMonthLong(month), inc, exp, net, percentOf(net, inc)] });
  }
  const tn = sub(ti, te);
  rows.push({ cells: ["Total", ti, te, tn, percentOf(tn, ti)], style: "total" });
  return {
    kind: "monthly",
    title: "Monthly summary",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    currency: reportCurrency(choice),
    columns: [
      { label: "Month", kind: "text", width: 1.6 },
      { label: business ? "Revenue" : "Income", kind: "money" },
      { label: "Expenses", kind: "money" },
      { label: business ? "Net profit" : "Net savings", kind: "money" },
      { label: business ? "Margin" : "Savings rate", kind: "percent", width: 0.9 },
    ],
    rows,
    notes: [
      "Transfers, owner movements and excluded categories are not counted.",
      business ? "Margin = net profit ÷ revenue." : "Savings rate = net savings ÷ income.",
      ...conversionNotes(choice, conv),
      ...singleCurrencyNote(choice, input.monthly.map((m) => m.currency)),
    ],
  };
}

/* ------------------------------------------------------------ transactions */

export const typeLabel: Record<LedgerRow["type"], string> = { income: "Income", expense: "Expense", transfer: "Transfer" };

export function buildLedger(input: {
  workspace: string;
  from: string;
  to: string;
  baseCurrency: string;
  ledger: LedgerRow[];
  total: number;
  accountName: (id: string | null) => string;
  accountCurrency: (id: string | null) => string | undefined;
  categoryName: (id: string | null) => string;
}): ReportDoc {
  const rows: ReportRow[] = input.ledger.map((t) => {
    // Only cross-currency transfers have a separate received amount worth showing.
    const destCurrency = t.type === "transfer" ? input.accountCurrency(t.transfer_account_id) : undefined;
    const received = t.transfer_amount !== null && destCurrency && destCurrency !== t.currency ? destCurrency : null;
    return {
    currency: t.currency,
    cellCurrency: received ? { 8: received } : undefined,
    cells: [
      t.date,
      typeLabel[t.type],
      t.description,
      t.type === "transfer" ? "" : input.categoryName(t.category_id),
      input.accountName(t.account_id),
      t.type === "transfer" ? input.accountName(t.transfer_account_id) : "",
      dec(t.amount),
      t.currency,
      received ? dec(t.transfer_amount) : null,
      received,
      t.tags.join(", "),
      t.notes ?? "",
      String(t.documentCount),
    ],
  };
  });
  return {
    kind: "transactions",
    title: "Transactions",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    currency: input.baseCurrency,
    columns: [
      { label: "Date", kind: "date", width: 1.05 },
      { label: "Type", kind: "text", width: 0.8 },
      { label: "Description", kind: "text", width: 1.9 },
      { label: "Category", kind: "text", width: 1.3 },
      { label: "Account", kind: "text", width: 1.2 },
      { label: "To account", kind: "text", width: 1.2 },
      { label: "Amount", kind: "money", width: 1.05 },
      { label: "Currency", kind: "text", width: 0.9 },
      { label: "Received", kind: "money", width: 1.05 },
      { label: "Received in", kind: "text", width: 0.9 },
      { label: "Tags", kind: "text", width: 1.1 },
      { label: "Notes", kind: "text", width: 1.5 },
      { label: "Receipts", kind: "int", width: 0.9 },
    ],
    rows,
    notes: [
      "Amounts are as recorded, in each account's own currency. Nothing is converted.",
      "Amounts are positive; the Type column gives the direction. Transfers move money between your own accounts and are not income or expenses.",
      "Received is filled in only for transfers between accounts in different currencies: the amount that arrived, in the destination account's currency.",
    ],
    truncated: input.ledger.length < input.total ? { shown: input.ledger.length, total: input.total } : undefined,
  };
}

/** Currencies present in the rows the report reads, base first. */
export function currenciesIn(base: string, ...lists: Array<Array<{ currency: string }> | undefined>): string[] {
  const set = new Set<string>([base]);
  for (const l of lists) for (const r of l ?? []) set.add(r.currency);
  return [base, ...[...set].filter((c) => c !== base).sort()];
}

export const reportFileName = (doc: Pick<ReportDoc, "title" | "workspace" | "from" | "to">, ext: string) =>
  `${doc.workspace} ${doc.title} ${doc.from} to ${doc.to}`.replace(/[^\p{L}\p{N} _-]+/gu, "").replace(/\s+/g, "-").toLowerCase() + `.${ext}`;
