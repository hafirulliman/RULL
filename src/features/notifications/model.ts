/**
 * In-app reminders, worked out from data the user can already see.
 * Pure functions (no React, no network) so the rules are easy to test.
 */
import { z } from "zod";
import { daysUntil, formatDate } from "@/lib/dates";

export const prefsSchema = z.object({
  recurring: z.boolean().default(true),
  budgets: z.boolean().default(true),
  tax: z.boolean().default(true),
  /** Warn about recurring items due within this many days (0 = due today or overdue). */
  daysAhead: z.number().int().min(0).max(14).default(3),
  /** Keys of reminders the user dismissed (newest last). */
  dismissed: z.array(z.string().max(120)).max(200).default([]),
});
export type NotificationPrefs = z.infer<typeof prefsSchema>;

/** Stored JSON → preferences, falling back to defaults for anything unexpected. */
export function readPrefs(stored: unknown): NotificationPrefs {
  const r = prefsSchema.safeParse(stored ?? {});
  return r.success ? r.data : prefsSchema.parse({});
}

/** Adds a dismissed key, keeping the list bounded (oldest dropped first). */
export function dismiss(prefs: NotificationPrefs, key: string): NotificationPrefs {
  const rest = prefs.dismissed.filter((k) => k !== key);
  return { ...prefs, dismissed: [...rest, key].slice(-200) };
}

export type ReminderKind = "recurring" | "budget" | "tax";
export type ReminderTone = "critical" | "warning" | "info";

export interface Reminder {
  /** Stable id; changes when the situation changes (next due date, month, level). */
  key: string;
  kind: ReminderKind;
  tone: ReminderTone;
  title: string;
  detail: string;
  /** Where to go, and which workspace to switch to first. */
  to: string;
  workspaceId?: string;
  /** For sorting: lower = more urgent. */
  rank: number;
}

export interface RecurringInput {
  id: string;
  workspaceId: string;
  workspaceName: string;
  description: string;
  amountText: string;
  nextDueDate: string | null;
  paused: boolean;
}
export interface BudgetInput {
  budgetId: string;
  workspaceId: string;
  workspaceName: string;
  categoryName: string;
  percent: number;
  alertPercent: number;
  spentText: string;
  amountText: string;
}
export interface TaxInput {
  yearOfAssessment: number;
  filed: boolean;
  hasBusinessIncome: boolean;
  /** From the verified rule set; absent when LHDN's dates aren't in LUMA. */
  filing?: { withoutBusiness: string; withBusiness: string };
}

/** How long before a tax deadline the reminder appears. */
export const TAX_LEAD_DAYS = 60;

function dueText(days: number, iso: string): string {
  if (days < 0) return `Overdue since ${formatDate(iso)}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days (${formatDate(iso)})`;
}

export function buildReminders(
  input: { recurring: RecurringInput[]; budgets: BudgetInput[]; tax: TaxInput[]; month: string },
  prefs: NotificationPrefs,
  now = new Date(),
): Reminder[] {
  const out: Reminder[] = [];

  if (prefs.recurring) {
    for (const r of input.recurring) {
      if (r.paused || !r.nextDueDate) continue;
      const days = daysUntil(r.nextDueDate, now);
      if (days > prefs.daysAhead) continue;
      out.push({
        key: `recurring:${r.id}:${r.nextDueDate}`,
        kind: "recurring",
        tone: days < 0 ? "critical" : days === 0 ? "warning" : "info",
        title: r.description,
        detail: `${dueText(days, r.nextDueDate)} · ${r.amountText} · ${r.workspaceName}`,
        to: "/recurring",
        workspaceId: r.workspaceId,
        rank: days,
      });
    }
  }

  if (prefs.budgets) {
    for (const b of input.budgets) {
      const over = b.percent > 100;
      if (!over && b.percent < b.alertPercent) continue;
      out.push({
        key: `budget:${b.budgetId}:${input.month}:${over ? "over" : "near"}`,
        kind: "budget",
        tone: over ? "critical" : "warning",
        title: over ? `${b.categoryName} budget is over` : `${b.categoryName} budget is at ${Math.floor(b.percent)}%`,
        detail: `${b.spentText} of ${b.amountText} this month · ${b.workspaceName}`,
        to: "/budgets",
        workspaceId: b.workspaceId,
        rank: over ? -50 : 50,
      });
    }
  }

  if (prefs.tax) {
    for (const t of input.tax) {
      if (t.filed || !t.filing) continue;
      const due = t.hasBusinessIncome ? t.filing.withBusiness : t.filing.withoutBusiness;
      const days = daysUntil(due, now);
      if (days > TAX_LEAD_DAYS) continue;
      const form = t.hasBusinessIncome ? "Form B" : "Form BE";
      out.push({
        key: `tax:${t.yearOfAssessment}:${due}`,
        kind: "tax",
        tone: days < 0 ? "critical" : days <= 14 ? "warning" : "info",
        title: days < 0 ? `YA ${t.yearOfAssessment} return was due ${formatDate(due)}` : `File your YA ${t.yearOfAssessment} return (${form})`,
        detail:
          days < 0
            ? `${form} deadline has passed. If you've already filed on MyTax, mark YA ${t.yearOfAssessment} as filed in LUMA.`
            : `LHDN deadline ${formatDate(due)} · ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} left`}`,
        to: `/tax?ya=${t.yearOfAssessment}`,
        rank: days,
      });
    }
  }

  const dismissed = new Set(prefs.dismissed);
  return out.filter((r) => !dismissed.has(r.key)).sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
}
