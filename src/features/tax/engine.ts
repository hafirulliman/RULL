/**
 * Malaysian individual income tax ESTIMATE, driven entirely by a rule set.
 *
 *   aggregate income      = sum of statutory income from each source
 * − deductions            (e.g. approved gifts, within their limits)
 * = total income
 * − reliefs               (each within its own and its group's limit;
 *                          only claims the user has confirmed)
 * = chargeable income     (never below zero)
 *   tax on chargeable income by the resident scale (or the non-resident rate)
 * − rebates               (individual, spouse, zakat — never below zero)
 * = tax payable
 * − tax already paid      (PCB/MTD, instalments, other)
 * = balance to pay (positive) or refund due (negative)
 *
 * All amounts are exact: BigInt in 1/10,000 units, rounded to sen only at the
 * points shown. Not an official assessment.
 */
import { fromUnits, toUnits } from "@/lib/money";
import type { Condition, Relief, RuleDefinition } from "./rules";

export interface TaxProfile {
  residency: "resident" | "non_resident";
  maritalStatus: "single" | "married" | "divorced" | "widowed";
  isDisabled: boolean;
  spouseNoIncome: boolean;
  spouseDisabled: boolean;
}
export interface IncomeInput {
  kind: string;
  amount: string | number;
}
export interface ClaimInput {
  code: string;
  amount: string | number;
  units: number | null;
  confirmed: boolean;
}
export interface PaymentInput {
  kind: "pcb" | "instalment" | "zakat" | "other";
  amount: string | number;
}

export interface ReliefLine {
  code: string;
  ref?: string;
  label: string;
  stage: "relief" | "deduction";
  claimed: string;
  allowed: string;
  /** Why less than claimed was allowed. */
  limitedBy?: "own_limit" | "group_limit" | "income_limit";
  automatic: boolean;
}
export interface BandLine {
  from: string;
  to: string | null;
  rate: string;
  taxable: string;
  tax: string;
}
export interface TaxResult {
  aggregateIncome: string;
  deductions: ReliefLine[];
  totalIncome: string;
  reliefs: ReliefLine[];
  totalReliefs: string;
  chargeableIncome: string;
  bands: BandLine[];
  taxCharged: string;
  rebates: { label: string; amount: string }[];
  taxPayable: string;
  paid: { pcb: string; instalment: string; other: string; total: string };
  /** Positive = still to pay; negative = refund due. */
  balance: string;
  warnings: string[];
  /** False when the rules can't estimate this case (e.g. no verified non-resident rate). */
  supported: boolean;
}

const SEN = 100n; // 1 sen = 100 units of 1/10,000
const ZERO = 0n;
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);

/** Round half up to whole sen. */
function toSen(units: bigint): bigint {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const r = ((abs + SEN / 2n) / SEN) * SEN;
  return neg ? -r : r;
}

/** units × percent (string with ≤ 2 decimals), rounded half up to 1/10,000. */
function applyPercent(units: bigint, pct: string): bigint {
  const [i, f = ""] = pct.split(".");
  const hundredths = BigInt(i!) * 100n + BigInt((f + "00").slice(0, 2));
  return (units * hundredths + 5000n) / 10000n;
}

function holds(when: Condition, p: TaxProfile): boolean {
  switch (when) {
    case "always":
      return true;
    case "disabled":
      return p.isDisabled;
    case "married_spouse_no_income":
      return p.maritalStatus === "married" && p.spouseNoIncome;
    case "married_spouse_disabled":
      return p.maritalStatus === "married" && p.spouseDisabled;
  }
}

/** Whether a relief can be claimed by this person (used by the UI checklist too). */
export function reliefApplies(r: Relief, p: TaxProfile): boolean {
  return p.residency === "resident" && holds(r.when, p);
}

export function calculateTax(rules: RuleDefinition, profile: TaxProfile, incomes: IncomeInput[], claims: ClaimInput[], payments: PaymentInput[]): TaxResult {
  const warnings: string[] = [];
  const resident = profile.residency === "resident";
  const aggregate = incomes.reduce((s, i) => s + toUnits(i.amount), ZERO);
  for (const n of rules.incomeNotes) {
    const total = incomes.filter((i) => i.kind === n.kind).reduce((s, i) => s + toUnits(i.amount), ZERO);
    if (total > (n.above === undefined ? ZERO : toUnits(n.above))) warnings.push(n.message);
  }
  const nonResidentRate = rules.nonResident?.rate;
  const supported = resident || nonResidentRate !== undefined;
  if (!supported) warnings.push(`RULL doesn't hold a verified non-resident tax rate for YA ${rules.yearOfAssessment}, so no estimate is shown.`);

  // Sum the user's confirmed claim lines per code.
  const byCode = new Map<string, { amount: bigint; units: number }>();
  const known = new Set(rules.reliefs.map((r) => r.code));
  let unconfirmed = 0;
  for (const c of claims) {
    if (!known.has(c.code)) {
      warnings.push(`A claim uses "${c.code}", which isn't in the rules for YA ${rules.yearOfAssessment}. It was left out.`);
      continue;
    }
    if (!c.confirmed) {
      unconfirmed++;
      continue;
    }
    const cur = byCode.get(c.code) ?? { amount: ZERO, units: 0 };
    cur.amount += toUnits(c.amount);
    cur.units += c.units ?? 0;
    byCode.set(c.code, cur);
  }
  if (unconfirmed) warnings.push(`${unconfirmed} claim${unconfirmed === 1 ? " isn't" : "s aren't"} confirmed yet and ${unconfirmed === 1 ? "is" : "are"} not counted.`);

  // Apply each relief's own limit, then each group's combined limit (in rule order).
  const groupLeft = new Map(rules.groups.map((g) => [g.key, toUnits(g.cap)]));
  const lines = (stage: "relief" | "deduction", base: bigint): ReliefLine[] => {
    const out: ReliefLine[] = [];
    for (const r of rules.reliefs) {
      if (r.stage !== stage) continue;
      if (!reliefApplies(r, profile)) {
        if (byCode.has(r.code)) warnings.push(`"${r.label}" doesn't apply to your situation as entered, so it was left out.`);
        continue;
      }
      let claimed: bigint;
      if (r.kind === "automatic") claimed = toUnits(r.cap!);
      else if (r.kind === "per_unit") claimed = BigInt(byCode.get(r.code)?.units ?? 0) * toUnits(r.perUnit!);
      else claimed = byCode.get(r.code)?.amount ?? ZERO;
      if (claimed === ZERO) continue;

      let allowed = claimed;
      let limitedBy: ReliefLine["limitedBy"];
      if (r.kind !== "automatic" && r.cap !== null && allowed > toUnits(r.cap)) {
        allowed = toUnits(r.cap);
        limitedBy = "own_limit";
      }
      if (r.capPercentOfAggregate) {
        const lim = applyPercent(base, r.capPercentOfAggregate);
        if (allowed > lim) {
          allowed = lim;
          limitedBy = "income_limit";
        }
      }
      if (r.group) {
        const left = groupLeft.get(r.group)!;
        if (allowed > left) {
          allowed = left;
          limitedBy = "group_limit";
        }
        groupLeft.set(r.group, left - allowed);
      }
      out.push({ code: r.code, ref: r.ref, label: r.label, stage, claimed: fromUnits(claimed), allowed: fromUnits(allowed), limitedBy, automatic: r.kind === "automatic" });
    }
    return out;
  };

  // Non-residents get no reliefs or rebates; deductions still apply.
  const deductions = lines("deduction", aggregate);
  const totalDeductions = deductions.reduce((s, l) => s + toUnits(l.allowed), ZERO);
  const totalIncome = max(ZERO, aggregate - totalDeductions);
  const reliefs = resident ? lines("relief", totalIncome) : [];
  if (!resident && byCode.size) warnings.push("Non-residents can't claim personal reliefs or rebates.");
  const totalReliefs = reliefs.reduce((s, l) => s + toUnits(l.allowed), ZERO);
  const chargeable = max(ZERO, totalIncome - totalReliefs);

  // Tax on chargeable income.
  const bands: BandLine[] = [];
  let tax = ZERO;
  if (resident) {
    let lower = ZERO;
    for (const b of rules.resident.bands) {
      const upper = b.upTo === null ? null : toUnits(b.upTo);
      if (chargeable <= lower) break;
      const taxable = (upper === null ? chargeable : min(chargeable, upper)) - lower;
      const t = applyPercent(taxable, b.rate);
      tax += t;
      bands.push({ from: fromUnits(lower), to: upper === null ? null : fromUnits(upper), rate: b.rate, taxable: fromUnits(taxable), tax: fromUnits(t) });
      if (upper === null) break;
      lower = upper;
    }
  } else if (nonResidentRate !== undefined) {
    tax = applyPercent(chargeable, nonResidentRate);
    bands.push({ from: "0.0000", to: null, rate: nonResidentRate, taxable: fromUnits(chargeable), tax: fromUnits(tax) });
  }
  tax = toSen(tax);

  // Rebates.
  const rebates: TaxResult["rebates"] = [];
  let remaining = tax;
  const rebate = (label: string, amount: bigint) => {
    const a = min(amount, remaining);
    if (a > ZERO) {
      rebates.push({ label, amount: fromUnits(a) });
      remaining -= a;
    }
  };
  const ri = rules.rebates;
  if (resident && ri.individual && chargeable <= toUnits(ri.individual.maxChargeableIncome)) rebate("Individual rebate", toUnits(ri.individual.amount));
  if (resident && ri.spouse && profile.maritalStatus === "married" && profile.spouseNoIncome && chargeable <= toUnits(ri.spouse.maxChargeableIncome)) {
    rebate("Spouse rebate", toUnits(ri.spouse.amount));
  }
  const zakat = payments.filter((p) => p.kind === "zakat").reduce((s, p) => s + toUnits(p.amount), ZERO);
  if (zakat > ZERO) {
    if (resident && ri.zakat) rebate("Zakat / fitrah", zakat);
    else if (!resident) warnings.push("Zakat rebate applies to residents only.");
  }
  const taxPayable = remaining;

  const sum = (k: PaymentInput["kind"]) => payments.filter((p) => p.kind === k).reduce((s, p) => s + toUnits(p.amount), ZERO);
  const pcb = sum("pcb");
  const instalment = sum("instalment");
  const other = sum("other");
  const paid = pcb + instalment + other;

  return {
    aggregateIncome: fromUnits(aggregate),
    deductions,
    totalIncome: fromUnits(totalIncome),
    reliefs,
    totalReliefs: fromUnits(totalReliefs),
    chargeableIncome: fromUnits(chargeable),
    bands,
    taxCharged: fromUnits(tax),
    rebates,
    taxPayable: fromUnits(taxPayable),
    paid: { pcb: fromUnits(pcb), instalment: fromUnits(instalment), other: fromUnits(other), total: fromUnits(paid) },
    balance: fromUnits(taxPayable - paid),
    warnings,
    supported,
  };
}
