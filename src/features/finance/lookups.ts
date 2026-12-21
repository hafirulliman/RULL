import { useMemo } from "react";
import { useAccounts, type AccountWithBalance } from "@/features/accounts/api";
import { useCategories, type Category } from "@/features/categories/api";

/** Id → record maps for rendering transaction rows. */
export function useLookups() {
  const accounts = useAccounts();
  const categories = useCategories();
  const accountMap = useMemo(() => new Map<string, AccountWithBalance>((accounts.data ?? []).map((a) => [a.id, a])), [accounts.data]);
  const categoryMap = useMemo(() => new Map<string, Category>((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);
  return { accounts, categories, accountMap, categoryMap, ready: !accounts.isPending && !categories.isPending };
}
