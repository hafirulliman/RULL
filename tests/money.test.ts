import { describe, expect, it } from "vitest";
import { amountToInput, compareAmounts, formatMoney, parseAmountInput, sumAmounts, toUnits } from "@/lib/money";
import { monthsBetween, resolvePeriod } from "@/lib/dates";

describe("exact sums", () => {
  it("adds without float error", () => {
    expect(0.1 + 0.2).not.toBe(0.3); // the problem we avoid
    expect(sumAmounts([0.1, 0.2])).toBe("0.3000");
    expect(sumAmounts(["5687.70", "192.30", -7.7])).toBe("5872.3000");
  });
  it("handles large balances", () => expect(sumAmounts(["999999999999.9999", "0.0001"])).toBe("1000000000000.0000"));
  it("compares", () => expect(compareAmounts("10.00", 9.999)).toBe(1));
  it("rejects garbage", () => expect(() => toUnits("12abc")).toThrow());
});

describe("parseAmountInput", () => {
  it("accepts grouped input", () => expect(parseAmountInput("1,234.50")).toEqual({ ok: true, value: "1234.50" }));
  it("rejects 3 decimals (sen has 2)", () => expect(parseAmountInput("1.234").ok).toBe(false));
  it("accepts whole ringgit", () => expect(parseAmountInput("31000")).toEqual({ ok: true, value: "31000" }));
  it("accepts a typed RM prefix", () => expect(parseAmountInput("RM 12.50")).toEqual({ ok: true, value: "12.50" }));
  it("rejects zero and negative", () => {
    expect(parseAmountInput("0").ok).toBe(false);
    expect(parseAmountInput("-5").ok).toBe(false);
  });
  it("allows negative opening balances when asked", () =>
    expect(parseAmountInput("-250.00", { allowNegative: true, allowZero: true })).toEqual({ ok: true, value: "-250.00" }));
  it("rejects absurd sizes", () => expect(parseAmountInput("1".repeat(17)).ok).toBe(false));
});

describe("formatting", () => {
  it("formats MYR", () => expect(formatMoney(1234.5)).toBe("RM\u00a01,234.50"));
  it("always formats as RM", () => {
    expect(formatMoney(31000)).toBe("RM\u00a031,000.00");
    expect(formatMoney(1234567, { compact: true })).toBe("RM\u00a01.2M");
  });
  it("signs", () => {
    expect(formatMoney(-7.7)).toBe("−RM\u00a07.70");
    expect(formatMoney(5, { sign: "always" })).toBe("+RM\u00a05.00");
  });
  it("edit value", () => {
    expect(amountToInput(12.3)).toBe("12.30");
    expect(amountToInput(12)).toBe("12");
    expect(amountToInput(31000)).toBe("31000");
  });
});

describe("periods", () => {
  const now = new Date(2026, 1, 15); // 15 Feb 2026
  it("this month", () => expect(resolvePeriod("this_month", now)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" }));
  it("last month across year", () =>
    expect(resolvePeriod("last_month", new Date(2026, 0, 10))).toMatchObject({ from: "2025-12-01", to: "2025-12-31" }));
  it("last 6 months", () => expect(resolvePeriod("last_6_months", now)).toMatchObject({ from: "2025-09-01", to: "2026-02-28" }));
  it("custom swaps reversed dates", () =>
    expect(resolvePeriod("custom", now, { from: "2026-03-01", to: "2026-01-01" })).toMatchObject({ from: "2026-01-01", to: "2026-03-01" }));
  it("months between", () => expect(monthsBetween("2025-11-15", "2026-01-03")).toEqual(["2025-11-01", "2025-12-01", "2026-01-01"]));
});
