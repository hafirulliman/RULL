import { describe, expect, it } from "vitest";
import { csvField, toCsv } from "@/lib/csv";
import { convertAmount, formatPlain, toCurrencyDecimal } from "@/lib/money";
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

describe("convertAmount", () => {
  it("is exact", () => {
    expect(convertAmount("40000", "0.0032")).toBe("128.0000");
    expect(convertAmount("0.1", "3")).toBe("0.3000");
    expect(convertAmount("100.00", "4.4721")).toBe("447.2100");
  });
  it("rounds half away from zero", () => {
    expect(convertAmount("0.0001", "0.5")).toBe("0.0001");
    expect(convertAmount("-0.0001", "0.5")).toBe("-0.0001");
    expect(convertAmount("1", "0.00004999")).toBe("0.0000");
  });
  it("accepts numeric rates from the API", () => expect(convertAmount("31000", 0.0031)).toBe("96.1000"));
  it("rejects negative rates", () => expect(() => convertAmount("1", "-1")).toThrow());
});

describe("export number formats", () => {
  it("rounds to currency decimals", () => {
    expect(toCurrencyDecimal("1234.5", "MYR")).toBe("1234.50");
    expect(toCurrencyDecimal("1234.005", "MYR")).toBe("1234.01");
    expect(toCurrencyDecimal("-0.004", "MYR")).toBe("0.00");
    expect(toCurrencyDecimal("31000.5", "KRW")).toBe("31001");
  });
  it("groups with ASCII minus", () => {
    expect(formatPlain("-1234567.8", "MYR")).toBe("-1,234,567.80");
    expect(formatPlain("40000", "KRW")).toBe("40,000");
  });
});

describe("last year preset", () => {
  it("covers the previous calendar year", () =>
    expect(resolvePeriod("last_year", new Date(2026, 11, 21))).toMatchObject({ from: "2025-01-01", to: "2025-12-31" }));
});

import { buildCashFlow, buildMonthly, buildProfitLoss, percentOf, previousPeriod, ratesAsOf, reportFileName } from "@/features/reports/model";
import type { ExchangeRate, ReportLine } from "@/features/reports/api";

const line = (p: Partial<ReportLine>): ReportLine => ({
  type: "expense", treatment: "normal", category_id: "c1", name: "Food", color: "", icon: "", currency: "MYR", total: 0, transaction_count: 1, ...p,
});
const rate = (currency: string, r: number, date: string): ExchangeRate => ({
  id: currency + date, workspace_id: "w", currency, rate: r, effective_date: date, note: null, created_by: null, created_at: "", updated_at: "",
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
  it("picks the latest rate on or before a date", () => {
    const m = ratesAsOf([rate("KRW", 0.003, "2026-01-01"), rate("KRW", 0.0032, "2026-06-01"), rate("KRW", 0.004, "2027-01-01")], "2026-12-31");
    expect(m.get("KRW")?.rate).toBe(0.0032);
  });

  const lines = [
    line({ type: "income", category_id: "s", name: "Sales", total: 3250.55 }),
    line({ category_id: "r", name: "Rent", total: 800 }),
    line({ category_id: "f", name: "Food", total: 99.45 }),
    line({ type: "expense", treatment: "owner_drawing", category_id: "d", name: "Drawings", total: 500 }),
    line({ type: "income", treatment: "owner_contribution", category_id: "o", name: "Capital", total: 1000 }),
    line({ treatment: "excluded", category_id: "x", name: "Reimbursable", total: 42 }),
    line({ category_id: "f", name: "Food", total: 40000, currency: "KRW" }),
  ];

  it("profit and loss keeps owner movements and other currencies out", () => {
    const doc = buildProfitLoss({ business: true, workspace: "Biz", from: "2026-12-01", to: "2026-12-31", lines, previous: undefined, choice: { mode: "single", currency: "MYR" }, rates: [] });
    const find = (label: string) => doc.rows.find((r) => r.cells[0] === label)?.cells;
    expect(find("Total revenue")?.[1]).toBe("3250.5500");
    expect(find("Total expenses")?.[1]).toBe("899.4500");
    expect(find("Net profit")?.[1]).toBe("2351.1000");
    expect(find("Drawings")?.[1]).toBe("500.0000");
    expect(find("Reimbursable (money out)")?.[1]).toBe("42.0000");
    expect(doc.notes.join(" ")).toContain("KRW amounts are reported separately");
  });

  it("combined view converts only with entered rates and lists them", () => {
    const doc = buildProfitLoss({
      business: false, workspace: "Me", from: "2026-12-01", to: "2026-12-31", lines, previous: [], choice: { mode: "combined", base: "MYR" },
      rates: [rate("KRW", 0.0032, "2026-12-01")],
    });
    expect(doc.rows.find((r) => r.cells[0] === "Total expenses")?.cells[1]).toBe("1027.4500"); // 899.45 + 128
    expect(doc.notes.join(" ")).toContain("1 KRW = 0.0032 MYR");
  });

  it("combined view reports currencies without a rate", () => {
    const doc = buildProfitLoss({ business: false, workspace: "Me", from: "2026-12-01", to: "2026-12-31", lines, previous: undefined, choice: { mode: "combined", base: "MYR" }, rates: [] });
    expect(doc.rows.find((r) => r.cells[0] === "Total expenses")?.cells[1]).toBe("899.4500");
    expect(doc.notes.join(" ")).toContain("Not included because no rate was entered on or before the period end: KRW");
  });

  it("cash flow totals add up", () => {
    const acc = (name: string, currency: string, o: number, i: number, out: number, ti: number, to: number) => ({
      account_id: name, name, type: "bank" as const, currency, archived: false, opening: o, money_in: i, money_out: out, transfers_in: ti, transfers_out: to,
      closing: o + i - out + ti - to, transaction_count: 1,
    });
    const doc = buildCashFlow({ workspace: "W", from: "2026-12-01", to: "2026-12-31", accounts: [acc("Bank", "MYR", 5200, 3250.55, 1300, 0, 500), acc("Cash", "MYR", 0, 0, 0, 500, 0), acc("Won", "KRW", 0, 0, 0, 40000, 0)], choice: { mode: "single", currency: "MYR" }, rates: [] });
    expect(doc.rows.at(-1)?.cells).toEqual(["Total", "5200.0000", "3250.5500", "1300.0000", "500.0000", "500.0000", "7150.5500"]);
  });

  it("monthly has one row per month plus total", () => {
    const doc = buildMonthly({ business: true, workspace: "W", from: "2026-10-01", to: "2026-12-31", monthly: [{ month: "2026-12-01", currency: "MYR", income: 100, expense: 25 }], choice: { mode: "single", currency: "MYR" }, rates: [] });
    expect(doc.rows).toHaveLength(4);
    expect(doc.rows.at(-1)?.cells).toEqual(["Total", "100.0000", "25.0000", "75.0000", "75.0"]);
  });

  it("file names are safe", () => expect(reportFileName({ workspace: "Aiman's Biz", title: "Profit and loss", from: "2026-01-01", to: "2026-12-31" }, "pdf")).toBe("aimans-biz-profit-and-loss-2026-01-01-to-2026-12-31.pdf"));
});
