/**
 * Checks the YA 2025 rule set exactly as shipped in the migration, against
 * LHDN's own worked example and the published tax schedule.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateTax, type TaxProfile } from "@/features/tax/engine";
import { parseRules, type RuleDefinition } from "@/features/tax/rules";

const sql = readFileSync(new URL("../supabase/migrations/20261221000600_tax_rules_ya2025.sql", import.meta.url), "utf8");
const json = sql.split("$json$")[1]!;
const parsed = parseRules(JSON.parse(json));
if (!parsed.ok) throw new Error(parsed.error);
const rules: RuleDefinition = parsed.rules;

const single: TaxProfile = { residency: "resident", maritalStatus: "single", isDisabled: false, spouseNoIncome: false, spouseDisabled: false };
const claim = (code: string, amount: string, units: number | null = null) => ({ code, amount, units, confirmed: true });

/** Tax on a chargeable income, using an income that G1 (RM9,000) brings down to it. */
function taxOn(chargeable: number) {
  return calculateTax(rules, single, [{ kind: "employment", amount: String(chargeable + 9000) }], [], []);
}

describe("YA 2025 rule set (from the migration)", () => {
  it("is a valid rule set for YA 2025", () => {
    expect(rules.yearOfAssessment).toBe(2025);
    expect(rules.nonResident).toBeUndefined();
  });

  it("matches LHDN's worked example: chargeable income RM45,500 → RM1,230.00", () => {
    const r = taxOn(45500);
    expect(r.chargeableIncome).toBe("45500.0000");
    expect(r.taxCharged).toBe("1230.0000");
    expect(r.rebates).toEqual([]); // above RM35,000: no individual rebate
  });

  it("matches the cumulative tax at the start of each band in the Tax Schedule", () => {
    const schedule: [number, string][] = [
      [5000, "0.0000"],
      [20000, "150.0000"],
      [35000, "600.0000"],
      [50000, "1500.0000"],
      [70000, "3700.0000"],
      [100000, "9400.0000"],
      [400000, "84400.0000"],
      [600000, "136400.0000"],
      [2000000, "528400.0000"],
    ];
    for (const [ci, tax] of schedule) expect(taxOn(ci).taxCharged, `RM${ci}`).toBe(tax);
    expect(taxOn(2000100).taxCharged).toBe("528430.0000"); // 30% above RM2,000,000
  });

  it("gives the RM400 rebate at RM35,000 but not above, never below zero", () => {
    expect(taxOn(35000).taxPayable).toBe("200.0000"); // 600 − 400
    expect(taxOn(35001).rebates).toEqual([]);
    expect(taxOn(15000).taxPayable).toBe("0.0000"); // 100 − 400 → 0
  });

  it("estimates a realistic salaried case", () => {
    // Married, spouse with no income, two young children, typical claims.
    const p: TaxProfile = { ...single, maritalStatus: "married", spouseNoIncome: true };
    const r = calculateTax(
      rules,
      p,
      [{ kind: "employment", amount: "96000" }],
      [
        claim("epf", "10560"), // limited to 4,000
        claim("life_insurance", "2400"),
        claim("socso", "475.40"), // limited to 350
        claim("lifestyle", "3100"), // limited to 2,500
        claim("medical_checks", "650"),
        claim("medical_dental", "1500"), // limited to 1,000
        claim("child_under_18", "0", 2), // 2 × 2,000
        claim("parents_medical", "7800"),
        claim("parents_exam", "900"), // group G2 leaves 200
      ],
      [
        { kind: "pcb", amount: "4200" },
        { kind: "zakat", amount: "300" },
      ],
    );
    // Reliefs: 9,000 + 4,000 (spouse) + 4,000 + 2,400 + 350 + 2,500 + 650 + 1,000 + 4,000 + 7,800 + 200 = 35,900
    expect(r.totalReliefs).toBe("35900.0000");
    expect(r.chargeableIncome).toBe("60100.0000");
    // 1,500 + 10,100 × 11% = 2,611
    expect(r.taxCharged).toBe("2611.0000");
    expect(r.rebates).toEqual([{ label: "Zakat / fitrah", amount: "300.0000" }]);
    expect(r.taxPayable).toBe("2311.0000");
    expect(r.balance).toBe("-1889.0000"); // refund
    expect(r.reliefs.find((l) => l.code === "parents_exam")).toMatchObject({ allowed: "200.0000", limitedBy: "group_limit" });
  });

  it("limits approved gifts to 10% of aggregate income", () => {
    const r = calculateTax(rules, single, [{ kind: "employment", amount: "50000" }], [claim("gift_approved", "8000"), claim("gift_government", "1000")], []);
    expect(r.deductions.map((d) => [d.code, d.allowed])).toEqual([
      ["gift_government", "1000.0000"],
      ["gift_approved", "5000.0000"],
    ]);
    expect(r.totalIncome).toBe("44000.0000");
  });

  it("shows no estimate for a non-resident instead of guessing a rate", () => {
    const r = calculateTax(rules, { ...single, residency: "non_resident" }, [{ kind: "employment", amount: "80000" }], [], []);
    expect(r.supported).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/non-resident/);
  });

  it("warns about rules it doesn't calculate", () => {
    const r = calculateTax(rules, single, [{ kind: "dividend", amount: "120000" }, { kind: "business", amount: "1000" }], [], []);
    expect(r.warnings.some((w) => w.includes("2%"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("statutory income"))).toBe(true);
  });
});
