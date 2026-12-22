/**
 * Report builders. Pure functions: database rows in, a generic ReportDoc out.
 * The screen, CSV, Excel and PDF all render the SAME ReportDoc, so an export
 * can never show different numbers from what you saw on screen.
 *
 * Amounts stay decimal strings and are added with BigInt (see lib/money).
 * Everything is in Ringgit Malaysia (RM); there is no currency conversion.
 */
import { addDaysISO, formatDate, formatMonthLong, monthsBetween, parseISODate, toISODate } from "@/lib/dates";
import { formatPlain, fromUnits, toUnits } from "@/lib/money";
import type { AccountActivity, LedgerRow, MonthlyTotal, ReportKind, ReportLine } from "./api";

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
}

export interface ReportDoc {
  kind: ReportKind;
  title: string;
  workspace: string;
  from: string;
  to: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  notes: string[];
  /** Rows not shown on screen (ledger preview). */
  truncated?: { shown: number; total: number };
}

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

/* -------------------------------------------------------- profit and loss */

interface Agg {
  key: string;
  name: string;
  type: ReportLine["type"];
  treatment: ReportLine["treatment"];
  total: string;
  count: number;
}

function aggregate(lines: ReportLine[]): Map<string, Agg> {
  const out = new Map<string, Agg>();
  for (const l of lines) {
    const v = dec(l.total);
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
}): ReportDoc {
  const { business } = input;
  const prev = previousPeriod(input.from, input.to);
  const now = aggregate(input.lines);
  const before = aggregate(input.previous ?? []);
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
    for (const k of new Set([...now.values(), ...before.values()].filter((a) => a.treatment === "excluded").map((a) => a.key))) {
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
  ];

  return {
    kind: "profit_loss",
    title: business ? "Profit and loss" : "Income statement",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    columns,
    rows,
    notes,
  };
}

/* --------------------------------------------------------------- cash flow */

export function buildCashFlow(input: {
  workspace: string;
  from: string;
  to: string;
  accounts: AccountActivity[];
}): ReportDoc {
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
    const values = fields.map((f) => dec(a[f]));
    values.forEach((v, i) => (totals[i] = add(totals[i]!, v)));
    rows.push({ cells: [`${a.name}${a.archived ? " (archived)" : ""}`, ...values] });
  }
  if (!rows.length) rows.push({ cells: ["No accounts yet", ...fields.map(() => "0")], style: "muted" });
  rows.push({ cells: ["Total", ...totals], style: "total" });
  const change = sub(totals[5]!, totals[0]!);

  return {
    kind: "cash_flow",
    title: "Cash flow",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    columns,
    rows,
    notes: [
      `Net change in balances: ${change.startsWith("-") ? "-" : "+"}RM${formatPlain(change.replace(/^-/, ""))}.`,
      "Money in and money out include every income and expense, including owner movements and categories you excluded from totals. Transfers between your accounts are shown separately.",
      "Opening balance = the account's starting balance plus everything recorded before the period.",
    ],
  };
}

/* ----------------------------------------------------------------- monthly */

export function buildMonthly(input: {
  business: boolean;
  workspace: string;
  from: string;
  to: string;
  monthly: MonthlyTotal[];
}): ReportDoc {
  const { business } = input;
  const rows: ReportRow[] = [];
  let ti = "0";
  let te = "0";
  for (const month of monthsBetween(input.from, input.to)) {
    let inc = "0";
    let exp = "0";
    for (const m of input.monthly) {
      if (m.month.slice(0, 7) !== month.slice(0, 7)) continue;
      inc = add(inc, dec(m.income));
      exp = add(exp, dec(m.expense));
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
    ],
  };
}

/* ------------------------------------------------------------ transactions */

export const typeLabel: Record<LedgerRow["type"], string> = { income: "Income", expense: "Expense", transfer: "Transfer" };

export function buildLedger(input: {
  workspace: string;
  from: string;
  to: string;
  ledger: LedgerRow[];
  total: number;
  accountName: (id: string | null) => string;
  categoryName: (id: string | null) => string;
}): ReportDoc {
  const rows: ReportRow[] = input.ledger.map((t) => ({
    cells: [
      t.date,
      typeLabel[t.type],
      t.description,
      t.type === "transfer" ? "" : input.categoryName(t.category_id),
      input.accountName(t.account_id),
      t.type === "transfer" ? input.accountName(t.transfer_account_id) : "",
      dec(t.amount),
      t.tags.join(", "),
      t.notes ?? "",
      String(t.documentCount),
    ],
  }));
  return {
    kind: "transactions",
    title: "Transactions",
    workspace: input.workspace,
    from: input.from,
    to: input.to,
    columns: [
      { label: "Date", kind: "date", width: 1.05 },
      { label: "Type", kind: "text", width: 0.8 },
      { label: "Description", kind: "text", width: 1.9 },
      { label: "Category", kind: "text", width: 1.3 },
      { label: "Account", kind: "text", width: 1.2 },
      { label: "To account", kind: "text", width: 1.2 },
      { label: "Amount", kind: "money", width: 1.1 },
      { label: "Tags", kind: "text", width: 1.1 },
      { label: "Notes", kind: "text", width: 1.5 },
      { label: "Receipts", kind: "int", width: 0.9 },
    ],
    rows,
    notes: [
      "Amounts are positive; the Type column gives the direction. Transfers move money between your own accounts and are not income or expenses.",
    ],
    truncated: input.ledger.length < input.total ? { shown: input.ledger.length, total: input.total } : undefined,
  };
}

export const reportFileName = (doc: Pick<ReportDoc, "title" | "workspace" | "from" | "to">, ext: string) =>
  `${doc.workspace} ${doc.title} ${doc.from} to ${doc.to}`.replace(/[^\p{L}\p{N} _-]+/gu, "").replace(/\s+/g, "-").toLowerCase() + `.${ext}`;
