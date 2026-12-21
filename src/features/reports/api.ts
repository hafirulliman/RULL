import { useMutation, useQuery } from "@tanstack/react-query";
import type { Database, Tables } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

type Fn = Database["public"]["Functions"];
export type ReportLine = Omit<Fn["report_lines"]["Returns"][number], "category_id"> & { category_id: string | null };
export type AccountActivity = Fn["report_account_activity"]["Returns"][number];
export type MonthlyTotal = Fn["monthly_totals"]["Returns"][number];
export type ExchangeRate = Tables<"exchange_rates">;
export type ReportKind = "profit_loss" | "cash_flow" | "monthly" | "transactions";
export type ExportFormat = "csv" | "xlsx" | "pdf";

function useReportRpc<T>(name: string, from: string, to: string, enabled: boolean, call: (wsId: string) => PromiseLike<{ data: T | null; error: unknown }>) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("report", name, from, to),
    enabled,
    queryFn: async () => {
      const { data, error } = await call(wsId);
      if (error) throw error;
      return data ?? ([] as unknown as T);
    },
    placeholderData: (prev) => prev,
  });
}

export const useReportLines = (from: string, to: string, enabled = true) =>
  useReportRpc("lines", from, to, enabled, (ws) => getSupabase().rpc("report_lines", { _workspace_id: ws, _from: from, _to: to })) as ReturnType<
    typeof useQuery<ReportLine[]>
  >;
export const useAccountActivity = (from: string, to: string, enabled = true) =>
  useReportRpc("accounts", from, to, enabled, (ws) => getSupabase().rpc("report_account_activity", { _workspace_id: ws, _from: from, _to: to }));
export const useReportMonthly = (from: string, to: string, enabled = true) =>
  useReportRpc("monthly", from, to, enabled, (ws) => getSupabase().rpc("monthly_totals", { _workspace_id: ws, _from: from, _to: to }));

export function useExchangeRates() {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("exchange-rates"),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("exchange_rates")
        .select("*")
        .eq("workspace_id", wsId)
        .order("currency")
        .order("effective_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useSaveExchangeRate() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async (input: { currency: string; rate: string; effective_date: string; note: string | null }) => {
      const { error } = await getSupabase()
        .from("exchange_rates")
        // rate is sent as a decimal string so it is stored exactly
        .insert({ workspace_id: wsId, ...input, rate: input.rate as unknown as number });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteExchangeRate() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("exchange_rates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export interface LedgerRow {
  id: string;
  date: string;
  type: Database["public"]["Enums"]["transaction_type"];
  description: string;
  notes: string | null;
  amount: number;
  currency: string;
  transfer_amount: number | null;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  tags: string[];
  documentCount: number;
}

/** Every transaction in the period, oldest first, read in pages of 1,000. */
export async function fetchLedger(wsId: string, from: string, to: string, limit = Infinity): Promise<{ rows: LedgerRow[]; total: number }> {
  const PAGE = 1000;
  const rows: LedgerRow[] = [];
  let total = 0;
  for (let offset = 0; offset < limit; offset += PAGE) {
    const end = Math.min(offset + PAGE, limit) - 1;
    const { data, error, count } = await getSupabase()
      .from("transactions")
      .select(
        "id, date, type, description, notes, amount, currency, transfer_amount, account_id, transfer_account_id, category_id, transaction_tags(tags(name)), transaction_documents(document_id)",
        { count: "exact" },
      )
      .eq("workspace_id", wsId)
      .gte("date", from)
      .lte("date", to)
      .order("date")
      .order("created_at")
      .order("id")
      .range(offset, end);
    if (error) throw error;
    total = count ?? 0;
    for (const { transaction_tags, transaction_documents, ...t } of data ?? []) {
      rows.push({
        ...t,
        tags: (transaction_tags ?? []).map((x) => x.tags?.name).filter((n): n is string => !!n),
        documentCount: (transaction_documents ?? []).length,
      });
    }
    if ((data ?? []).length < end - offset + 1 || rows.length >= total) break;
  }
  return { rows, total };
}

export function useLedgerPreview(from: string, to: string, enabled: boolean) {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("report", "ledger", from, to),
    enabled,
    queryFn: () => fetchLedger(wsId, from, to, 200),
    placeholderData: (prev) => prev,
  });
}

/** Records the export in the workspace activity log (no amounts are logged). */
export async function logExport(wsId: string, report: ReportKind, format: ExportFormat, from: string, to: string) {
  const { error } = await getSupabase().rpc("log_export", { _workspace_id: wsId, _report: report, _format: format, _from: from, _to: to });
  if (error) throw error;
}
