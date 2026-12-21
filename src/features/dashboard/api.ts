import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

export function usePeriodSummary(from: string, to: string) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("summary", from, to),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("period_summary", { _workspace_id: wsId, _from: from, _to: to });
      if (error) throw error;
      return data;
    },
    placeholderData: (prev) => prev,
  });
}

export function useMonthlyTotals(from: string, to: string) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("monthly", from, to),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("monthly_totals", { _workspace_id: wsId, _from: from, _to: to });
      if (error) throw error;
      return data;
    },
    placeholderData: (prev) => prev,
  });
}

export function useCategoryTotals(from: string, to: string, kind: "income" | "expense") {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("category-totals", kind, from, to),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("category_totals", { _workspace_id: wsId, _from: from, _to: to, _kind: kind });
      if (error) throw error;
      return data;
    },
    placeholderData: (prev) => prev,
  });
}
