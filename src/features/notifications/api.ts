/**
 * Reminders for the signed-in user across every workspace they belong to.
 * Each workspace's queries live under that workspace's query key, so posting a
 * recurring item or changing a budget refreshes its reminders automatically.
 */
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { qk } from "@/lib/queryClient";
import { getSupabase } from "@/lib/supabase";
import { formatMoney } from "@/lib/money";
import { toISODate, startOfMonth } from "@/lib/dates";
import { useUser } from "@/features/auth/AuthProvider";
import { usePreferences, useUpdatePreferences } from "@/features/account/api";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { realMemberships } from "@/features/workspaces/api";
import { pickRuleSet, useRuleSets, useTaxYears } from "@/features/tax/api";
import { buildReminders, dismiss, readPrefs, type BudgetInput, type NotificationPrefs, type RecurringInput, type Reminder, type TaxInput } from "./model";

export function useNotificationPrefs(): NotificationPrefs {
  const prefs = usePreferences();
  return useMemo(() => readPrefs(prefs.data?.notifications), [prefs.data?.notifications]);
}

export function useSaveNotificationPrefs() {
  const update = useUpdatePreferences();
  return useMutation({
    mutationFn: (next: NotificationPrefs) => update.mutateAsync({ notifications: next }),
  });
}

export function useDismissReminder() {
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const qc = useQueryClient();
  const user = useUser();
  return (key: string) => {
    const next = dismiss(prefs, key);
    // Hide it straight away; the server copy follows.
    qc.setQueryData(qk.preferences(user.id), (old: Record<string, unknown> | null | undefined) => (old ? { ...old, notifications: next } : old));
    return save.mutateAsync(next);
  };
}

/** Merges per-workspace results; defined once so TanStack Query can memoize it. */
function combineLists<T>(results: { data?: T[]; isLoading: boolean }[]) {
  return { data: results.flatMap((r) => r.data ?? []), loading: results.some((r) => r.isLoading) };
}

export function useReminders(): { reminders: Reminder[]; loading: boolean } {
  const user = useUser();
  const { memberships: all, active } = useWorkspace();
  // In training mode only the sample workspace's reminders show (nothing
  // real appears during a demo); otherwise the training workspace is left out.
  const training = active.workspace.is_training;
  const memberships = useMemo(
    () => (training ? all.filter((m) => m.workspace.id === active.workspace.id) : realMemberships(all)),
    [all, active.workspace.id, training],
  );
  const prefs = useNotificationPrefs();
  const month = toISODate(startOfMonth(new Date()));

  const recurring = useQueries({
    queries: memberships.map((m) => ({
      queryKey: [...qk.ws(m.workspace.id), "reminders", "recurring"],
      enabled: prefs.recurring,
      queryFn: async (): Promise<RecurringInput[]> => {
        const { data, error } = await getSupabase()
          .from("recurring_transactions")
          .select("id, workspace_id, description, amount, next_due_date, paused")
          .eq("workspace_id", m.workspace.id)
          .eq("paused", false)
          .not("next_due_date", "is", null);
        if (error) throw error;
        return data.map((r) => ({
          id: r.id,
          workspaceId: r.workspace_id,
          workspaceName: m.workspace.name,
          description: r.description,
          amountText: formatMoney(r.amount),
          nextDueDate: r.next_due_date,
          paused: r.paused,
        }));
      },
    })),
    combine: combineLists<RecurringInput>,
  });

  const budgets = useQueries({
    queries: memberships.map((m) => ({
      queryKey: [...qk.ws(m.workspace.id), "reminders", "budgets", month],
      enabled: prefs.budgets,
      queryFn: async (): Promise<BudgetInput[]> => {
        const { data, error } = await getSupabase().rpc("budget_progress", { _workspace_id: m.workspace.id, _month: month });
        if (error) throw error;
        return data.map((b) => ({
          budgetId: b.budget_id,
          workspaceId: m.workspace.id,
          workspaceName: m.workspace.name,
          categoryName: b.category_name,
          percent: Number(b.percent),
          alertPercent: b.alert_percent,
          spentText: formatMoney(b.spent),
          amountText: formatMoney(b.amount),
        }));
      },
    })),
    combine: combineLists<BudgetInput>,
  });

  const years = useTaxYears();
  const ruleSets = useRuleSets();
  const draftIds = (years.data ?? []).filter((y) => y.status === "draft").map((y) => y.id);
  const businessYears = useQuery({
    queryKey: ["tax", user.id, "reminders", "business-years", draftIds],
    enabled: prefs.tax && draftIds.length > 0,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("tax_income_items").select("tax_year_id").eq("kind", "business").in("tax_year_id", draftIds);
      if (error) throw error;
      return new Set(data.map((r) => r.tax_year_id));
    },
  });

  return useMemo(() => {
    const tax: TaxInput[] = (years.data ?? []).map((y) => ({
      yearOfAssessment: y.year_of_assessment,
      filed: y.status === "filed",
      hasBusinessIncome: businessYears.data?.has(y.id) ?? false,
      filing: pickRuleSet(ruleSets.data, y)?.rules?.filing,
    }));
    const reminders = buildReminders(
      {
        recurring: recurring.data,
        budgets: budgets.data,
        tax: prefs.tax && !training && (draftIds.length === 0 || businessYears.data) ? tax : [],
        month,
      },
      prefs,
    );
    return { reminders, loading: recurring.loading || budgets.loading || years.isLoading };
  }, [recurring, budgets, years.data, years.isLoading, ruleSets.data, businessYears.data, prefs, month, draftIds.length, training]);
}
