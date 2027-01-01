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
/**
 * Whether the database has transactions.time_of_day (migration
 * 20270101000100). Until it is run, lists are sorted without it and the time
 * is not saved, so the app keeps working.
 */
let hasTimeColumn = true;
const missingColumn = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42703" || e.code === "PGRST204") && /time_of_day/.test(e.message ?? "");

function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, " ").trim().slice(0, 80);
}

export function useTransactions(filters: TransactionFilters) {
  const { wsId, key } = useWs();
  return useInfiniteQuery({
    queryKey: key("transactions", filters),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await listPage(pageParam, hasTimeColumn);
      const { data, error, count } = missingColumn(res.error) ? ((hasTimeColumn = false), await listPage(pageParam, false)) : res;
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

  function listPage(pageParam: number, withTime: boolean) {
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
          q = q.order("date", { ascending: true });
          if (withTime) q = q.order("time_of_day", { ascending: true, nullsFirst: true });
          q = q.order("created_at", { ascending: true });
          break;
        case "amount_desc":
          q = q.order("amount", { ascending: false }).order("date", { ascending: false });
          break;
        case "amount_asc":
          q = q.order("amount", { ascending: true }).order("date", { ascending: false });
          break;
        default:
          q = q.order("date", { ascending: false });
          if (withTime) q = q.order("time_of_day", { ascending: false, nullsFirst: false });
          q = q.order("created_at", { ascending: false });
      }
      return q.range(pageParam, pageParam + PAGE - 1);
  }
}

export function useRecentTransactions(limit = 6) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("transactions", "recent", limit),
    queryFn: async () => {
      const run = (withTime: boolean) => {
        let q = getSupabase()
          .from("transactions")
          .select("*, transaction_tags(tags(name)), transaction_documents(document_id)")
          .eq("workspace_id", wsId)
          .order("date", { ascending: false });
        if (withTime) q = q.order("time_of_day", { ascending: false, nullsFirst: false });
        return q.order("created_at", { ascending: false }).limit(limit);
      };
      const res = await run(hasTimeColumn);
      const { data, error } = missingColumn(res.error) ? ((hasTimeColumn = false), await run(false)) : res;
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
  date: string;
  /** "HH:MM" local time, or null. */
  time_of_day: string | null;
  description: string;
  notes: string | null;
  tags: string[];
}

export function useSaveTransaction() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: TransactionInput }) => {
      const sb = getSupabase();
      const { tags, time_of_day, ...fields } = input;
      // Decimal strings keep amounts exact.
      const base = { ...fields, amount: fields.amount as unknown as number };
      const write = (withTime: boolean) => {
        const row = withTime ? { ...base, time_of_day } : base;
        return id
          ? sb.from("transactions").update(row).eq("id", id).select().single()
          : sb.from("transactions").insert({ ...row, workspace_id: wsId }).select().single();
      };
      let res = await write(hasTimeColumn);
      if (missingColumn(res.error)) {
        hasTimeColumn = false;
        res = await write(false);
      }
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

export interface TotalsRow {
  type: TransactionType;
  amount: number;
  category_id: string | null;
}

/**
 * Every transaction matching the Activity filters (type, amount, category only),
 * read in pages of 1,000, so totals cover the whole result and not only the
 * rows on screen.
 */
export function useTransactionTotals(filters: TransactionFilters, enabled: boolean) {
  const { wsId, key } = useWs();
  const { sort: _sort, ...f } = filters;
  return useQuery({
    queryKey: key("transactions", "totals", f),
    enabled,
    queryFn: async () => {
      const PAGE_SIZE = 1000;
      const out: TotalsRow[] = [];
      for (let offset = 0; offset < 50_000; offset += PAGE_SIZE) {
        let q = getSupabase().from("transactions").select("type, amount, category_id").eq("workspace_id", wsId);
        if (f.from) q = q.gte("date", f.from);
        if (f.to) q = q.lte("date", f.to);
        if (f.type) q = q.eq("type", f.type);
        if (f.categoryId) q = q.eq("category_id", f.categoryId);
        if (f.accountId) q = q.or(`account_id.eq.${f.accountId},transfer_account_id.eq.${f.accountId}`);
        const s = f.search ? cleanSearch(f.search) : "";
        if (s) q = q.or(`description.ilike.*${s}*,notes.ilike.*${s}*`);
        const { data, error } = await q.order("id").range(offset, offset + PAGE_SIZE - 1);
        if (error) throw error;
        out.push(...(data ?? []));
        if ((data ?? []).length < PAGE_SIZE) break;
      }
      return out;
    },
  });
}
