import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  const { wsId, key, invalidate } = useWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: CategoryInput }) => {
      const sb = getSupabase();
      // A new category goes to the end of its list (after any order the user set).
      const same = (qc.getQueryData<Category[]>(key("categories")) ?? []).filter((c) => c.kind === input.kind);
      const last = same.reduce((m, c) => Math.max(m, c.sort_order), 0);
      const res = id
        ? await sb.from("categories").update(input).eq("id", id).select().single()
        : await sb.from("categories").insert({ ...input, workspace_id: wsId, sort_order: last + 1 }).select().single();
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

/**
 * Saves a new order for one list (expense or income), given as ids top to bottom.
 * The list moves at once (optimistic); if saving fails it goes back.
 */
export function useReorderCategories() {
  const { wsId, key, invalidate } = useWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const sb = getSupabase();
      const { error } = await sb.rpc("reorder_categories", { _workspace_id: wsId, _ids: ids });
      if (!error) return;
      // Database not updated yet (migration 20261231000100 not run): one update per row instead.
      if (error.code !== "PGRST202") throw error;
      const results = await Promise.all(
        ids.map((id, i) => sb.from("categories").update({ sort_order: i + 1 }).eq("id", id).eq("workspace_id", wsId)),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key("categories") });
      const before = qc.getQueryData<Category[]>(key("categories"));
      const pos = new Map(ids.map((id, i) => [id, i + 1]));
      qc.setQueryData<Category[]>(key("categories"), (old) =>
        old
          ?.map((c) => (pos.has(c.id) ? { ...c, sort_order: pos.get(c.id)! } : c))
          .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
      );
      return { before };
    },
    onError: (_e, _ids, ctx) => {
      if (ctx?.before) qc.setQueryData(key("categories"), ctx.before);
    },
    onSettled: invalidate,
  });
}
