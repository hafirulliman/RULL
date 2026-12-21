import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

export type Transaction = Tables<"transactions">;
export type TransactionType = Enums<"transaction_type">;
export type TransactionWithTags = Transaction & { tags: string[]; documentCount?: number };

export type SortKey = "date_desc" | "date_asc" | "amount_desc" | "amount_asc";

export interface TransactionFilters {
  from?: string;
  to?: string;
  type?: TransactionType | "";
  accountId?: string;
  categoryId?: string;
  search?: string;
  sort?: SortKey;
}

const PAGE = 50;

/** Characters with meaning in PostgREST filter syntax are stripped from search. */
function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, " ").trim().slice(0, 80);
}

export function useTransactions(filters: TransactionFilters) {
  const { wsId, key } = useWs();
  return useInfiniteQuery({
    queryKey: key("transactions", filters),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("transactions")
        .select("*, transaction_tags(tags(name)), transaction_documents(document_id)", { count: "exact" })
        .eq("workspace_id", wsId);
      if (filters.from) q = q.gte("date", filters.from);
      if (filters.to) q = q.lte("date", filters.to);
      if (filters.type) q = q.eq("type", filters.type);
      if (filters.categoryId) q = q.eq("category_id", filters.categoryId);
      if (filters.accountId) q = q.or(`account_id.eq.${filters.accountId},transfer_account_id.eq.${filters.accountId}`);
      const s = filters.search ? cleanSearch(filters.search) : "";
      if (s) q = q.or(`description.ilike.*${s}*,notes.ilike.*${s}*`);
      switch (filters.sort ?? "date_desc") {
        case "date_asc":
          q = q.order("date", { ascending: true }).order("created_at", { ascending: true });
          break;
        case "amount_desc":
          q = q.order("amount", { ascending: false }).order("date", { ascending: false });
          break;
        case "amount_asc":
          q = q.order("amount", { ascending: true }).order("date", { ascending: false });
          break;
        default:
          q = q.order("date", { ascending: false }).order("created_at", { ascending: false });
      }
      const { data, error, count } = await q.range(pageParam, pageParam + PAGE - 1);
      if (error) throw error;
      const rows: TransactionWithTags[] = (data ?? []).map(({ transaction_tags, transaction_documents, ...t }) => ({
        ...t,
        tags: (transaction_tags ?? []).map((x) => x.tags?.name).filter((n): n is string => !!n),
        documentCount: (transaction_documents ?? []).length,
      }));
      return { rows, count: count ?? 0, next: pageParam + PAGE };
    },
    getNextPageParam: (last) => (last.next < last.count ? last.next : undefined),
  });
}

export function useRecentTransactions(limit = 6) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("transactions", "recent", limit),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("transactions")
        .select("*, transaction_tags(tags(name)), transaction_documents(document_id)")
        .eq("workspace_id", wsId)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []).map(({ transaction_tags, transaction_documents, ...t }): TransactionWithTags => ({
        ...t,
        tags: (transaction_tags ?? []).map((x) => x.tags?.name).filter((n): n is string => !!n),
        documentCount: (transaction_documents ?? []).length,
      }));
    },
  });
}

export interface TransactionInput {
  type: TransactionType;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  amount: string;
  transfer_amount: string | null;
  date: string;
  description: string;
  notes: string | null;
  tags: string[];
}

export function useSaveTransaction() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: TransactionInput }) => {
      const sb = getSupabase();
      const { tags, ...fields } = input;
      // Decimal strings keep amounts exact; currency is set by the database.
      const row = {
        ...fields,
        amount: fields.amount as unknown as number,
        transfer_amount: fields.transfer_amount as unknown as number | null,
      };
      const res = id
        ? await sb.from("transactions").update(row).eq("id", id).select().single()
        : await sb.from("transactions").insert({ ...row, workspace_id: wsId, currency: "XXX" }).select().single();
      if (res.error) throw res.error;
      const tagRes = await sb.rpc("set_transaction_tags", { _transaction_id: res.data.id, _names: tags });
      if (tagRes.error) throw tagRes.error;
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("transactions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
