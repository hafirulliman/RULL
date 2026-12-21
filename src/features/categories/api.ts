import { useMutation, useQuery } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

export type Category = Tables<"categories">;
export type CategoryKind = Enums<"category_kind">;
export type Treatment = Enums<"report_treatment">;

export const treatmentLabel: Record<Treatment, string> = {
  normal: "Counted",
  owner_drawing: "Owner drawing",
  owner_contribution: "Owner contribution",
  excluded: "Not counted",
};

export const treatmentHelp: Record<Treatment, string> = {
  normal: "Counted as income or expense in reports.",
  owner_drawing: "Money the owner takes out. Not a business expense.",
  owner_contribution: "Money the owner puts in. Not business income.",
  excluded: "Recorded, but not counted as income or expense (e.g. money received from your business).",
};

export function useCategories() {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("categories"),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("categories")
        .select("*")
        .eq("workspace_id", wsId)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  treatment: Treatment;
  icon: string;
  color: string;
}

export function useSaveCategory() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: CategoryInput }) => {
      const sb = getSupabase();
      const res = id
        ? await sb.from("categories").update(input).eq("id", id).select().single()
        : await sb.from("categories").insert({ ...input, workspace_id: wsId, sort_order: 100 }).select().single();
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useArchiveCategory() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { error } = await getSupabase()
        .from("categories")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteCategory() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
