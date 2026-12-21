import { useMutation, useQuery } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";
import type { TransactionType } from "@/features/transactions/api";

export type Recurring = Tables<"recurring_transactions">;
export type Frequency = Enums<"recurrence_frequency">;

export const frequencyUnit: Record<Frequency, [string, string]> = {
  daily: ["day", "days"],
  weekly: ["week", "weeks"],
  monthly: ["month", "months"],
  yearly: ["year", "years"],
};

export function describeSchedule(r: Pick<Recurring, "frequency" | "interval_count">): string {
  const [one, many] = frequencyUnit[r.frequency];
  if (r.interval_count === 1) return { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" }[r.frequency];
  return `Every ${r.interval_count} ${r.interval_count === 1 ? one : many}`;
}

export function useRecurring() {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("recurring"),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("recurring_transactions")
        .select("*")
        .eq("workspace_id", wsId)
        .order("next_due_date", { ascending: true, nullsFirst: false })
        .order("description");
      if (error) throw error;
      return data;
    },
  });
}

export interface RecurringInput {
  type: TransactionType;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  amount: string;
  transfer_amount: string | null;
  description: string;
  notes: string | null;
  frequency: Frequency;
  interval_count: number;
  start_date: string;
  end_date: string | null;
}

export function useSaveRecurring() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: RecurringInput }) => {
      const sb = getSupabase();
      const row = {
        ...input,
        amount: input.amount as unknown as number,
        transfer_amount: input.transfer_amount as unknown as number | null,
      };
      const res = id
        ? await sb.from("recurring_transactions").update(row).eq("id", id).select().single()
        : await sb.from("recurring_transactions").insert({ ...row, workspace_id: wsId }).select().single();
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useRecurringAction() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (a: { kind: "post" | "skip"; id: string } | { kind: "pause"; id: string; paused: boolean } | { kind: "delete"; id: string }) => {
      const sb = getSupabase();
      if (a.kind === "post") {
        const { data, error } = await sb.rpc("post_recurring", { _recurring_id: a.id });
        if (error) throw error;
        return data as number;
      }
      if (a.kind === "skip") {
        const { error } = await sb.rpc("skip_recurring", { _recurring_id: a.id });
        if (error) throw error;
        return 0;
      }
      if (a.kind === "pause") {
        const { error } = await sb.from("recurring_transactions").update({ paused: a.paused }).eq("id", a.id);
        if (error) throw error;
        return 0;
      }
      const { error } = await sb.from("recurring_transactions").delete().eq("id", a.id);
      if (error) throw error;
      return 0;
    },
    onSuccess: invalidate,
  });
}
