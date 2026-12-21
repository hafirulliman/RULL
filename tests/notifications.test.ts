import { describe, expect, it } from "vitest";
import { buildReminders, dismiss, readPrefs, TAX_LEAD_DAYS, type BudgetInput, type RecurringInput, type TaxInput } from "@/features/notifications/model";

const NOW = new Date(2026, 3, 10, 9, 0); // 10 Apr 2026, local time
const MONTH = "2026-04-01";
const prefs = readPrefs(undefined);

function rec(id: string, nextDueDate: string | null, extra: Partial<RecurringInput> = {}): RecurringInput {
  return { id, workspaceId: "w1", workspaceName: "Personal", description: `Bill ${id}`, amountText: "RM 10.00", nextDueDate, paused: false, ...extra };
}
function bud(id: string, percent: number, alertPercent = 80): BudgetInput {
  return { budgetId: id, workspaceId: "w2", workspaceName: "Business", categoryName: `Cat ${id}`, percent, alertPercent, spentText: "RM 1", amountText: "RM 2" };
}
const filing = { withoutBusiness: "2026-04-30", withBusiness: "2026-06-30" };
function tax(extra: Partial<TaxInput> = {}): TaxInput {
  return { yearOfAssessment: 2025, filed: false, hasBusinessIncome: false, filing, ...extra };
}
const build = (input: Partial<Parameters<typeof buildReminders>[0]>, p = prefs) =>
  buildReminders({ recurring: [], budgets: [], tax: [], month: MONTH, ...input }, p, NOW);

describe("notification preferences", () => {
  it("falls back to defaults for missing or malformed JSON", () => {
    expect(readPrefs(undefined)).toEqual({ recurring: true, budgets: true, tax: true, daysAhead: 3, dismissed: [] });
    expect(readPrefs({ daysAhead: 99 })).toEqual(readPrefs(undefined));
    expect(readPrefs("nonsense")).toEqual(readPrefs(undefined));
    expect(readPrefs({ budgets: false }).budgets).toBe(false);
  });

  it("dismiss is idempotent and keeps at most 200 keys, dropping the oldest", () => {
    let p = dismiss(prefs, "a");
    p = dismiss(p, "a");
    expect(p.dismissed).toEqual(["a"]);
    for (let i = 0; i < 205; i++) p = dismiss(p, `k${i}`);
    expect(p.dismissed).toHaveLength(200);
    expect(p.dismissed[0]).toBe("k5");
    expect(p.dismissed.at(-1)).toBe("k204");
  });
});

describe("recurring reminders", () => {
  it("shows overdue, today and within daysAhead; skips later, paused and unscheduled", () => {
    const r = build({
      recurring: [rec("late", "2026-04-08"), rec("today", "2026-04-10"), rec("soon", "2026-04-13"), rec("later", "2026-04-14"), rec("paused", "2026-04-10", { paused: true }), rec("none", null)],
    });
    expect(r.map((x) => [x.title, x.tone])).toEqual([
      ["Bill late", "critical"],
      ["Bill today", "warning"],
      ["Bill soon", "info"],
    ]);
    expect(r[0]!.key).toBe("recurring:late:2026-04-08");
    expect(r[0]!.workspaceId).toBe("w1");
    expect(r[2]!.detail).toContain("Due in 3 days");
  });

  it("respects daysAhead = 0 and the on/off switch", () => {
    const items = [rec("today", "2026-04-10"), rec("tomorrow", "2026-04-11")];
    expect(build({ recurring: items }, { ...prefs, daysAhead: 0 }).map((x) => x.title)).toEqual(["Bill today"]);
    expect(build({ recurring: items }, { ...prefs, recurring: false })).toEqual([]);
  });

  it("a new due date gives a new key, so a dismissed reminder comes back next time", () => {
    const first = build({ recurring: [rec("x", "2026-04-10")] });
    const p = dismiss(prefs, first[0]!.key);
    expect(build({ recurring: [rec("x", "2026-04-10")] }, p)).toEqual([]);
    expect(build({ recurring: [rec("x", "2026-04-12")] }, p)).toHaveLength(1);
  });
});

describe("budget reminders", () => {
  it("warns at the alert level and flags over-budget separately", () => {
    const r = build({ budgets: [bud("under", 79.9), bud("near", 80), bud("full", 100), bud("over", 100.01)] });
    expect(r.map((x) => [x.key, x.tone])).toEqual([
      ["budget:over:2026-04-01:over", "critical"],
      ["budget:full:2026-04-01:near", "warning"],
      ["budget:near:2026-04-01:near", "warning"],
    ]);
    expect(r.find((x) => x.key.startsWith("budget:full"))!.title).toBe("Cat full budget is at 100%");
  });

  it("dismissing 'near' doesn't hide a later 'over'", () => {
    const p = dismiss(prefs, "budget:b:2026-04-01:near");
    expect(build({ budgets: [bud("b", 90)] }, p)).toEqual([]);
    expect(build({ budgets: [bud("b", 120)] }, p)).toHaveLength(1);
  });
});

describe("tax reminders", () => {
  it("uses the Form BE date without business income and Form B with it", () => {
    const be = build({ tax: [tax()] });
    expect(be[0]!.key).toBe("tax:2025:2026-04-30");
    expect(be[0]!.title).toContain("Form BE");
    expect(be[0]!.tone).toBe("info");
    expect(build({ tax: [tax({ hasBusinessIncome: true })] })).toEqual([]); // 81 days away on 10 Apr
    const b = buildReminders({ recurring: [], budgets: [], tax: [tax({ hasBusinessIncome: true })], month: MONTH }, prefs, new Date(2026, 4, 1));
    expect(b[0]!.key).toBe("tax:2025:2026-06-30");
    expect(b[0]!.title).toContain("Form B)");
  });

  it(`appears only within ${TAX_LEAD_DAYS} days, and not for filed years or years without verified dates`, () => {
    expect(build({ tax: [tax({ filing: { withoutBusiness: "2026-06-10", withBusiness: "2026-06-30" } })] })).toEqual([]);
    expect(build({ tax: [tax({ filing: { withoutBusiness: "2026-06-09", withBusiness: "2026-06-30" } })] })).toHaveLength(1);
    expect(build({ tax: [tax({ filed: true })] })).toEqual([]);
    expect(build({ tax: [tax({ filing: undefined })] })).toEqual([]);
  });

  it("turns critical after the deadline and says how to clear it", () => {
    const r = buildReminders({ recurring: [], budgets: [], tax: [tax()], month: MONTH }, prefs, new Date(2026, 4, 2));
    expect(r[0]!.tone).toBe("critical");
    expect(r[0]!.detail).toContain("mark YA 2025 as filed");
  });
});

it("sorts the most urgent first across kinds", () => {
  const r = build({ recurring: [rec("soon", "2026-04-12"), rec("late", "2026-04-01")], budgets: [bud("over", 150), bud("near", 85)], tax: [tax()] });
  expect(r.map((x) => x.kind + ":" + x.title)).toEqual([
    "budget:Cat over budget is over",
    "recurring:Bill late",
    "recurring:Bill soon",
    "tax:File your YA 2025 return (Form BE)",
    "budget:Cat near budget is at 85%",
  ]);
});
