import { useMutation, useQuery } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

export function useBudgetProgress(month: string) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("budgets", month),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("budget_progress", { _workspace_id: wsId, _month: month });
      if (error) throw error;
      return data;
    },
  });
}

export function useSaveBudget() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, categoryId, amount, alertPercent }: { id?: string; categoryId: string | null; amount: string; alertPercent: number }) => {
      const sb = getSupabase();
      const row = { amount: amount as unknown as number, alert_percent: alertPercent };
      const res = id
        ? await sb.from("budgets").update(row).eq("id", id)
        : await sb.from("budgets").insert({ ...row, category_id: categoryId, workspace_id: wsId });
      if (res.error) throw res.error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteBudget() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("budgets").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
