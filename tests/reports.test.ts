import { describe, expect, it } from "vitest";
import { csvField, toCsv } from "@/lib/csv";
import { formatPlain, toMoneyDecimal } from "@/lib/money";
import { resolvePeriod } from "@/lib/dates";

describe("csv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvField('Kopi, "large"')).toBe('"Kopi, ""large"""');
    expect(csvField("a\nb")).toBe('"a\nb"');
    expect(csvField(null)).toBe("");
  });
  it("neutralises formulas in text", () => {
    expect(csvField("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvField("+60123")).toBe("'+60123");
    expect(csvField("-cmd")).toBe("'-cmd");
    expect(csvField("@SUM(A1)")).toBe("'@SUM(A1)");
  });
  it("keeps numeric negatives numeric", () => expect(csvField({ num: "-12.50" })).toBe("-12.50"));
  it("writes BOM and CRLF", () => expect(toCsv([["a", "b"], [{ num: "1" }, "ü"]])).toBe("\uFEFFa,b\r\n1,ü\r\n"));
});

describe("export number formats", () => {
  it("rounds to sen", () => {
    expect(toMoneyDecimal("1234.5")).toBe("1234.50");
    expect(toMoneyDecimal("1234.005")).toBe("1234.01");
    expect(toMoneyDecimal("-0.004")).toBe("0.00");
    expect(toMoneyDecimal("31000")).toBe("31000.00");
  });
  it("groups with ASCII minus", () => {
    expect(formatPlain("-1234567.8")).toBe("-1,234,567.80");
    expect(formatPlain("40000")).toBe("40,000.00");
  });
});

describe("last year preset", () => {
  it("covers the previous calendar year", () =>
    expect(resolvePeriod("last_year", new Date(2026, 11, 21))).toMatchObject({ from: "2025-01-01", to: "2025-12-31" }));
});

import { buildCashFlow, buildLedger, buildMonthly, buildProfitLoss, percentOf, previousPeriod, reportFileName } from "@/features/reports/model";
import type { ReportLine } from "@/features/reports/api";

const line = (p: Partial<ReportLine>): ReportLine => ({
  type: "expense", treatment: "normal", category_id: "c1", name: "Food", color: "", icon: "", total: 0, transaction_count: 1, ...p,
});

describe("report model", () => {
  it("percentOf rounds to one decimal", () => {
    expect(percentOf("1", "3")).toBe("33.3");
    expect(percentOf("2", "3")).toBe("66.7");
    expect(percentOf("-50", "200")).toBe("-25.0");
    expect(percentOf("1", "0")).toBeNull();
  });
  it("previous period", () => {
    expect(previousPeriod("2026-01-01", "2026-12-31")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(previousPeriod("2026-12-01", "2026-12-31")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(previousPeriod("2026-03-10", "2026-03-19")).toEqual({ from: "2026-02-28", to: "2026-03-09" });
  });

  const lines = [
    line({ type: "income", category_id: "s", name: "Sales", total: 3250.55 }),
    line({ category_id: "r", name: "Rent", total: 800 }),
    line({ category_id: "f", name: "Food", total: 99.45 }),
    line({ type: "expense", treatment: "owner_drawing", category_id: "d", name: "Drawings", total: 500 }),
    line({ type: "income", treatment: "owner_contribution", category_id: "o", name: "Capital", total: 1000 }),
    line({ treatment: "excluded", category_id: "x", name: "Reimbursable", total: 42 }),
  ];

  it("profit and loss keeps owner movements out of profit", () => {
    const doc = buildProfitLoss({ business: true, workspace: "Biz", from: "2026-12-01", to: "2026-12-31", lines, previous: undefined });
    const find = (label: string) => doc.rows.find((r) => r.cells[0] === label)?.cells;
    expect(find("Total revenue")?.[1]).toBe("3250.5500");
    expect(find("Total expenses")?.[1]).toBe("899.4500");
    expect(find("Net profit")?.[1]).toBe("2351.1000");
    expect(find("Drawings")?.[1]).toBe("500.0000");
    expect(find("Reimbursable (money out)")?.[1]).toBe("42.0000");
    expect(doc.notes.join(" ")).not.toMatch(/\b(currenc\w*|convert\w*|exchange)\b/i);
  });

  it("previous period sits next to this period", () => {
    const doc = buildProfitLoss({
      business: false, workspace: "Me", from: "2026-12-01", to: "2026-12-31", lines,
      previous: [line({ category_id: "f", name: "Food", total: 50 })],
    });
    const food = doc.rows.find((r) => r.cells[0] === "Food")?.cells;
    expect(food?.slice(1, 3)).toEqual(["99.4500", "50.0000"]);
    expect(doc.rows.find((r) => r.cells[0] === "Net savings")?.cells.slice(1, 3)).toEqual(["2351.1000", "-50.0000"]);
  });

  it("cash flow totals add up", () => {
    const acc = (name: string, o: number, i: number, out: number, ti: number, to: number) => ({
      account_id: name, name, type: "bank" as const, archived: false, opening: o, money_in: i, money_out: out, transfers_in: ti, transfers_out: to,
      closing: o + i - out + ti - to, transaction_count: 1,
    });
    const doc = buildCashFlow({ workspace: "W", from: "2026-12-01", to: "2026-12-31", accounts: [acc("Bank", 5200, 3250.55, 1300, 0, 500), acc("Cash", 0, 0, 0, 500, 0)] });
    expect(doc.rows.at(-1)?.cells).toEqual(["Total", "5200.0000", "3250.5500", "1300.0000", "500.0000", "500.0000", "7150.5500"]);
    expect(doc.notes[0]).toBe("Net change in balances: +RM1,950.55.");
  });

  it("monthly has one row per month plus total", () => {
    const doc = buildMonthly({ business: true, workspace: "W", from: "2026-10-01", to: "2026-12-31", monthly: [{ month: "2026-12-01", income: 100, expense: 25 }] });
    expect(doc.rows).toHaveLength(4);
    expect(doc.rows.at(-1)?.cells).toEqual(["Total", "100.0000", "25.0000", "75.0000", "75.0"]);
  });

  it("transactions have one amount column, no currency columns", () => {
    const doc = buildLedger({
      workspace: "W", from: "2026-12-01", to: "2026-12-31", total: 1,
      ledger: [{ id: "t", date: "2026-12-04", type: "transfer", description: "Float", notes: null, amount: 200, account_id: "a", transfer_account_id: "b", category_id: null, tags: [], documentCount: 0 }],
      accountName: (id) => (id === "a" ? "Bank" : id === "b" ? "Cash" : ""),
      categoryName: () => "Uncategorised",
    });
    expect(doc.columns.map((c) => c.label)).toEqual(["Date", "Type", "Description", "Category", "Account", "To account", "Amount", "Tags", "Notes", "Receipts"]);
    expect(doc.rows[0]?.cells).toEqual(["2026-12-04", "Transfer", "Float", "", "Bank", "Cash", "200.0000", "", "", "0"]);
  });

  it("file names are safe", () => expect(reportFileName({ workspace: "Aiman's Biz", title: "Profit and loss", from: "2026-01-01", to: "2026-12-31" }, "pdf")).toBe("aimans-biz-profit-and-loss-2026-01-01-to-2026-12-31.pdf"));
});
