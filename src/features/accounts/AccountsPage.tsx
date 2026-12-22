import { Banknote, ChevronDown, CreditCard, HandCoins, Landmark, LineChart, PiggyBank, Plus, Smartphone, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { friendlyError } from "@/lib/errors";
import { formatMoney, sumAmounts, toUnits } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import { accountTypeLabel, accountTypeOrder, useAccounts, type AccountType, type AccountWithBalance } from "./api";
import { AccountForm, isLiability } from "./AccountForm";

export const accountIcons: Record<AccountType, LucideIcon> = {
  bank: Landmark,
  savings: PiggyBank,
  cash: Banknote,
  ewallet: Smartphone,
  credit_card: CreditCard,
  loan: HandCoins,
  investment: LineChart,
  other: Wallet,
};

export function AccountBalance({ a, className }: { a: AccountWithBalance; className?: string }) {
  const owed = isLiability(a.type) && toUnits(a.balance) < 0n;
  return (
    <span className={cn("text-right", className)}>
      <span className={cn("block font-semibold tabular", toUnits(a.balance) < 0n && !owed && "text-negative")}>
        {formatMoney(owed ? -a.balance : a.balance)}
      </span>
      {owed && <span className="block text-xs text-muted">owed</span>}
    </span>
  );
}

/** Total over active accounts included in totals (exact BigInt sum, RM). */
export function useBalanceTotal(accounts: AccountWithBalance[] | undefined) {
  return useMemo(
    () => sumAmounts((accounts ?? []).filter((a) => !a.archived_at && a.include_in_total).map((a) => a.balance)),
    [accounts],
  );
}

function AccountRow({ a, onClick }: { a: AccountWithBalance; onClick: () => void }) {
  const Icon = accountIcons[a.type];
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left hover:bg-surface">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-muted">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{a.name}</span>
        <span className="block text-[13px] text-muted">
          {accountTypeLabel[a.type]}
          {!a.include_in_total && " · not in total"}
        </span>
      </span>
      <AccountBalance a={a} className="text-[15px]" />
    </button>
  );
}

export function AccountsPage() {
  const { workspace, canEdit } = useWs();
  const accounts = useAccounts();
  const [editing, setEditing] = useState<AccountWithBalance | "new" | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [params, setParams] = useSearchParams();
  // "/accounts?new=1" (from the dashboard's first-run card) opens the form straight away.
  useEffect(() => {
    if (params.get("new") === "1") {
      if (canEdit) setEditing("new");
      setParams({}, { replace: true });
    }
  }, [params, setParams, canEdit]);
  const active = (accounts.data ?? []).filter((a) => !a.archived_at);
  const archived = (accounts.data ?? []).filter((a) => a.archived_at);
  const total = useBalanceTotal(accounts.data);

  return (
    <>
      <PageHeader
        title="Accounts"
        description={workspace.name}
        actions={
          canEdit && (
            <Button size="sm" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              Add account
            </Button>
          )
        }
      />

      {accounts.isError ? (
        <ErrorState message={friendlyError(accounts.error, "Couldn't load accounts.")} onRetry={() => accounts.refetch()} />
      ) : accounts.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-card" />
          <Skeleton className="h-48 w-full rounded-card" />
        </div>
      ) : active.length === 0 && archived.length === 0 ? (
        <Card>
          <EmptyState
            icon={Landmark}
            title="No accounts yet"
            description="Add your bank accounts, cash, e-wallets and cards. Balances are calculated from your opening balance and every transaction."
            action={
              canEdit && (
                <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
                  Add your first account
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <p className="text-sm text-muted">Total balance</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight">{formatMoney(total)}</p>
          </Card>

          {accountTypeOrder
            .map((t) => ({ t, items: active.filter((a) => a.type === t) }))
            .filter((g) => g.items.length > 0)
            .map((g) => (
              <section key={g.t}>
                <h2 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-subtle">{accountTypeLabel[g.t]}</h2>
                <Card className="p-1.5">
                  {g.items.map((a) => (
                    <AccountRow key={a.id} a={a} onClick={() => canEdit && setEditing(a)} />
                  ))}
                </Card>
              </section>
            ))}

          {archived.length > 0 && (
            <section>
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                aria-expanded={showArchived}
                className="flex items-center gap-1 px-2 text-xs font-semibold uppercase tracking-wide text-subtle"
              >
                Archived ({archived.length}) <ChevronDown className={cn("size-3.5 transition-transform", showArchived && "rotate-180")} />
              </button>
              {showArchived && (
                <Card className="mt-1 p-1.5 opacity-80">
                  {archived.map((a) => (
                    <AccountRow key={a.id} a={a} onClick={() => canEdit && setEditing(a)} />
                  ))}
                </Card>
              )}
            </section>
          )}
        </div>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New account" : "Edit account"}>
        {editing !== null && (
          <AccountForm key={editing === "new" ? "new" : editing.id} existing={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
        )}
      </Dialog>
    </>
  );
}
