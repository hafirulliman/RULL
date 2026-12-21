/**
 * Shape of a Year-of-Assessment rule set (tax_rule_sets.definition).
 *
 * The rules are DATA, written by a migration from official LHDN documents and
 * listed with their sources. The engine never contains a tax figure of its own.
 * Every rule set is validated with this schema before use; an invalid or
 * unverified rule set is never used to calculate.
 */
import { z } from "zod";

const money = z.string().regex(/^\d{1,13}(\.\d{1,4})?$/, "decimal string");
const percent = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, "percent with up to 2 decimals");

/** Facts about the person a relief or rebate can depend on. */
export const conditions = ["always", "disabled", "married_spouse_no_income", "married_spouse_disabled"] as const;
export type Condition = (typeof conditions)[number];

export const reliefSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{1,40}$/),
  /** Item reference on the LHDN form, e.g. "D1" / "F1". */
  ref: z.string().max(10).optional(),
  label: z.string().min(1).max(160),
  help: z.string().max(600).optional(),
  /**
   * automatic: a fixed amount given when `when` holds (e.g. individual relief).
   * amount:    the user enters what they spent/paid; limited to `cap`.
   * per_unit:  the user enters a count (e.g. children); amount = units × perUnit.
   */
  kind: z.enum(["automatic", "amount", "per_unit"]),
  cap: money.nullable(),
  perUnit: money.optional(),
  unitLabel: z.string().max(30).optional(),
  /** Reliefs sharing a combined limit (e.g. medical sub-items). */
  group: z.string().regex(/^[a-z0-9_]{1,40}$/).optional(),
  /** deduction: taken off aggregate income before reliefs (e.g. approved gifts). */
  stage: z.enum(["relief", "deduction"]).default("relief"),
  /** Extra limit as a % of aggregate income (deductions only). */
  capPercentOfAggregate: percent.optional(),
  when: z.enum(conditions).default("always"),
  /** What to keep as evidence. */
  evidence: z.string().max(300).optional(),
  section: z.string().max(60).optional(),
});
export type Relief = z.infer<typeof reliefSchema>;

export const ruleDefinitionSchema = z
  .object({
    yearOfAssessment: z.number().int().min(2000).max(2100),
    currency: z.literal("MYR"),
    resident: z.object({
      /** Ascending bands. `upTo` is the top of the band (cumulative); the last has upTo null. */
      bands: z.array(z.object({ upTo: money.nullable(), rate: percent })).min(1),
    }),
    /** Omitted when no verified non-resident rate is held: the estimate is then not shown. */
    nonResident: z.object({ rate: percent }).optional(),
    rebates: z.object({
      individual: z.object({ amount: money, maxChargeableIncome: money }).optional(),
      spouse: z.object({ amount: money, maxChargeableIncome: money }).optional(),
      /** Zakat/fitrah: rebate equal to the amount paid, but not more than the tax charged. */
      zakat: z.boolean().default(false),
    }),
    groups: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), label: z.string().max(160), cap: money })).default([]),
    reliefs: z.array(reliefSchema),
    /**
     * Rules the engine does not compute, surfaced as warnings when they could apply:
     * shown when the person's income of `kind` is above `above` (or is any amount).
     */
    incomeNotes: z
      .array(z.object({ kind: z.enum(["employment", "business", "rental", "interest", "dividend", "pension", "other"]), above: money.optional(), message: z.string().min(1).max(600) }))
      .default([]),
    /** Official return-form deadlines for this YA (from LHDN), used for reminders. */
    filing: z
      .object({
        withoutBusiness: z.iso.date(),
        withBusiness: z.iso.date(),
        note: z.string().max(600).optional(),
      })
      .optional(),
    notes: z.array(z.string().max(600)).default([]),
  })
  .superRefine((d, ctx) => {
    const bands = d.resident.bands;
    bands.forEach((b, i) => {
      if ((b.upTo === null) !== (i === bands.length - 1)) ctx.addIssue({ code: "custom", message: "only the last band is open-ended", path: ["resident", "bands", i] });
      if (i > 0 && b.upTo !== null && bands[i - 1]!.upTo !== null && Number(b.upTo) <= Number(bands[i - 1]!.upTo)) {
        ctx.addIssue({ code: "custom", message: "bands must be ascending", path: ["resident", "bands", i] });
      }
    });
    const codes = new Set<string>();
    const groups = new Set(d.groups.map((g) => g.key));
    for (const [i, r] of d.reliefs.entries()) {
      if (codes.has(r.code)) ctx.addIssue({ code: "custom", message: `duplicate relief ${r.code}`, path: ["reliefs", i] });
      codes.add(r.code);
      if (r.group && !groups.has(r.group)) ctx.addIssue({ code: "custom", message: `unknown group ${r.group}`, path: ["reliefs", i] });
      if (r.kind === "per_unit" && !r.perUnit) ctx.addIssue({ code: "custom", message: "per_unit needs perUnit", path: ["reliefs", i] });
      if (r.kind === "automatic" && r.cap === null) ctx.addIssue({ code: "custom", message: "automatic needs an amount (cap)", path: ["reliefs", i] });
    }
  });

export type RuleDefinition = z.infer<typeof ruleDefinitionSchema>;

export interface RuleSource {
  title: string;
  url: string;
  accessed: string;
}

export type ParsedRules = { ok: true; rules: RuleDefinition } | { ok: false; error: string };

export function parseRules(definition: unknown): ParsedRules {
  const r = ruleDefinitionSchema.safeParse(definition);
  if (r.success) return { ok: true, rules: r.data };
  const first = r.error.issues[0];
  return { ok: false, error: first ? `${first.path.join(".")}: ${first.message}` : "invalid rule set" };
}
