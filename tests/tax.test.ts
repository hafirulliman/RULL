import { describe, expect, it } from "vitest";
import { calculateTax, type TaxProfile } from "@/features/tax/engine";
import { parseRules, type RuleDefinition } from "@/features/tax/rules";

// SYNTHETIC rules for testing the engine only. These are NOT Malaysian tax figures.
const TEST: RuleDefinition = (() => {
  const r = parseRules({
    yearOfAssessment: 2099,
    currency: "MYR",
    resident: { bands: [{ upTo: "10000", rate: "0" }, { upTo: "50000", rate: "10" }, { upTo: null, rate: "20" }] },
    nonResident: { rate: "30" },
    rebates: { individual: { amount: "100", maxChargeableIncome: "20000" }, spouse: { amount: "50", maxChargeableIncome: "20000" }, zakat: true },
    groups: [{ key: "med", label: "Medical", cap: "3000" }],
    reliefs: [
      { code: "self", label: "Individual", kind: "automatic", cap: "5000" },
      { code: "spouse", label: "Spouse", kind: "automatic", cap: "2000", when: "married_spouse_no_income" },
      { code: "disabled", label: "Disabled", kind: "automatic", cap: "1500", when: "disabled" },
      { code: "medical", label: "Medical", kind: "amount", cap: null, group: "med" },
      { code: "checkup", label: "Check-up", kind: "amount", cap: "500", group: "med" },
      { code: "child", label: "Child", kind: "per_unit", cap: null, perUnit: "1000", unitLabel: "child" },
      { code: "gifts", label: "Gifts", kind: "amount", cap: null, stage: "deduction", capPercentOfAggregate: "10" },
    ],
  });
  if (!r.ok) throw new Error(r.error);
  return r.rules;
})();

const single: TaxProfile = { residency: "resident", maritalStatus: "single", isDisabled: false, spouseNoIncome: false, spouseDisabled: false };
const claim = (code: string, amount: string, units: number | null = null, confirmed = true) => ({ code, amount, units, confirmed });

describe("tax engine", () => {
  it("applies own limits, group limits, per-unit reliefs and bands", () => {
    const r = calculateTax(TEST, single, [{ kind: "employment", amount: "60000" }], [claim("checkup", "800"), claim("medical", "3000"), claim("child", "0", 2)], [{ kind: "pcb", amount: "3000" }]);
    const allowed = Object.fromEntries(r.reliefs.map((l) => [l.code, [l.allowed, l.limitedBy]]));
    expect(allowed).toEqual({ self: ["5000.0000", undefined], medical: ["3000.0000", undefined], checkup: ["0.0000", "group_limit"], child: ["2000.0000", undefined] });
    expect(r.chargeableIncome).toBe("50000.0000");
    expect(r.bands.map((b) => b.tax)).toEqual(["0.0000", "4000.0000"]);
    expect(r.taxCharged).toBe("4000.0000");
    expect(r.rebates).toEqual([]);
    expect(r.balance).toBe("1000.0000");
  });

  it("limits deductions to a share of aggregate income", () => {
    const r = calculateTax(TEST, single, [{ kind: "business", amount: "60000" }], [claim("gifts", "10000")], []);
    expect(r.deductions[0]).toMatchObject({ allowed: "6000.0000", limitedBy: "income_limit" });
    expect(r.totalIncome).toBe("54000.0000");
  });

  it("rebates never take tax below zero; overpaid tax is a refund", () => {
    const r = calculateTax(TEST, single, [{ kind: "employment", amount: "25000" }], [], [{ kind: "zakat", amount: "2000" }, { kind: "pcb", amount: "500" }]);
    expect(r.chargeableIncome).toBe("20000.0000");
    expect(r.taxCharged).toBe("1000.0000");
    expect(r.rebates).toEqual([{ label: "Individual rebate", amount: "100.0000" }, { label: "Zakat / fitrah", amount: "900.0000" }]);
    expect(r.taxPayable).toBe("0.0000");
    expect(r.balance).toBe("-500.0000");
  });

  it("ignores unconfirmed and unknown claims, and says so", () => {
    const r = calculateTax(TEST, single, [{ kind: "employment", amount: "30000" }], [claim("medical", "1000", null, false), claim("made_up", "999")], []);
    expect(r.totalReliefs).toBe("5000.0000");
    expect(r.warnings.join(" ")).toMatch(/isn't confirmed yet/);
    expect(r.warnings.join(" ")).toMatch(/made_up/);
  });

  it("spouse and disability reliefs depend on the profile", () => {
    const p: TaxProfile = { ...single, maritalStatus: "married", spouseNoIncome: true, isDisabled: true };
    const r = calculateTax(TEST, p, [{ kind: "employment", amount: "30000" }], [], []);
    expect(r.reliefs.map((l) => l.code)).toEqual(["self", "spouse", "disabled"]);
    expect(r.chargeableIncome).toBe("21500.0000");
    // just above the rebate threshold: no individual/spouse rebate
    expect(r.rebates).toEqual([]);
  });

  it("non-residents: flat rate, no reliefs or rebates", () => {
    const r = calculateTax(TEST, { ...single, residency: "non_resident" }, [{ kind: "employment", amount: "60000" }], [claim("medical", "1000")], [{ kind: "zakat", amount: "100" }]);
    expect(r.reliefs).toEqual([]);
    expect(r.taxCharged).toBe("18000.0000");
    expect(r.taxPayable).toBe("18000.0000");
  });

  it("zero income gives zero tax", () => {
    const r = calculateTax(TEST, single, [], [], []);
    expect(r.chargeableIncome).toBe("0.0000");
    expect(r.taxPayable).toBe("0.0000");
  });

  it("rounds tax to the sen", () => {
    const r = calculateTax(TEST, single, [{ kind: "employment", amount: "15000.55" }], [], []);
    // (15000.55 − 5000 relief − 10000) × 10% = 0.055 → 0.06
    expect(r.taxCharged).toBe("0.0600");
  });
});

describe("rule validation", () => {
  it("rejects bands out of order and unknown groups", () => {
    expect(parseRules({ ...TEST, resident: { bands: [{ upTo: "100", rate: "0" }, { upTo: "50", rate: "1" }, { upTo: null, rate: "2" }] } }).ok).toBe(false);
    expect(parseRules({ ...TEST, reliefs: [{ code: "x", label: "x", kind: "amount", cap: null, group: "nope" }] }).ok).toBe(false);
    expect(parseRules({ ...TEST, resident: { bands: [{ upTo: "100", rate: "0" }] } }).ok).toBe(false);
  });
});
