import { useMutation, useQuery } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";

export type Account = Tables<"accounts">;
export type AccountType = Enums<"account_type">;
export type AccountWithBalance = Account & { balance: number; transaction_count: number };

export const accountTypeLabel: Record<AccountType, string> = {
  bank: "Bank account",
  savings: "Savings",
  cash: "Cash",
  ewallet: "E-wallet",
  credit_card: "Credit card",
  loan: "Loan",
  investment: "Investment",
  other: "Other",
};

export const accountTypeOrder: AccountType[] = ["bank", "savings", "cash", "ewallet", "credit_card", "loan", "investment", "other"];

/** Accounts with balances computed by the database (account_balances view). */
export function useAccounts() {
  const { wsId, key } = useWs();
  return useQuery({
    queryKey: key("accounts"),
    queryFn: async (): Promise<AccountWithBalance[]> => {
      const sb = getSupabase();
      const [accounts, balances] = await Promise.all([
        sb.from("accounts").select("*").eq("workspace_id", wsId).order("sort_order").order("created_at"),
        sb.from("account_balances").select("account_id, balance, transaction_count").eq("workspace_id", wsId),
      ]);
      if (accounts.error) throw accounts.error;
      if (balances.error) throw balances.error;
      const byId = new Map(balances.data.map((b) => [b.account_id, b]));
      return accounts.data.map((a) => ({
        ...a,
        balance: byId.get(a.id)?.balance ?? a.opening_balance,
        transaction_count: byId.get(a.id)?.transaction_count ?? 0,
      }));
    },
  });
}

export interface AccountInput {
  name: string;
  type: AccountType;
  currency: string;
  opening_balance: string;
  opening_date: string;
  include_in_total: boolean;
}

export function useSaveAccount() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: AccountInput }) => {
      const sb = getSupabase();
      // Amounts go to the database as decimal strings (exact).
      const row = { ...input, opening_balance: input.opening_balance as unknown as number };
      const res = id
        ? await sb.from("accounts").update(row).eq("id", id).select().single()
        : await sb.from("accounts").insert({ ...row, workspace_id: wsId }).select().single();
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useArchiveAccount() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { error } = await getSupabase()
        .from("accounts")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteAccount() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
