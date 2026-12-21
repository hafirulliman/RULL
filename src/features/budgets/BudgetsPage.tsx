import { ChevronLeft, ChevronRight, PiggyBank, Plus, Trash2, AlertTriangle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { AmountInput } from "@/components/ui/AmountInput";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { addMonths, formatMonthLong, parseISODate, startOfMonth, toISODate } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { amountToInput, parseAmountInput } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import { useCategories } from "@/features/categories/api";
import { useBudgetProgress, useDeleteBudget, useSaveBudget } from "./api";
import { BudgetRow, budgetState, type BudgetProgress } from "./BudgetRow";

function BudgetForm({ existing, taken, onDone }: { existing?: BudgetProgress; taken: (string | null)[]; onDone: () => void }) {
  const { workspace } = useWs();
  const categories = useCategories();
  const save = useSaveBudget();
  const del = useDeleteBudget();
  const options = (categories.data ?? []).filter(
    (c) => c.kind === "expense" && c.treatment === "normal" && !c.archived_at && !taken.includes(c.id),
  );
  const totalTaken = taken.includes(null);
  const [categoryId, setCategoryId] = useState<string>(existing ? existing.category_id ?? "" : totalTaken ? options[0]?.id ?? "" : "");
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, existing.currency) : "");
  const [alert, setAlert] = useState(existing?.alert_percent ?? 80);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const currency = workspace.base_currency;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const p = parseAmountInput(amount, currency);
    if (!p.ok) return setError(p.error);
    try {
      await save.mutateAsync({ id: existing?.budget_id, categoryId: categoryId || null, amount: p.value, alertPercent: alert });
      toast.success(existing ? "Budget updated" : "Budget added");
      onDone();
    } catch (err) {
      setError(financeError(err, "Couldn't save the budget."));
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 pb-5">
      {!existing && (
        <Select label="Budget for" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {!totalTaken && <option value="">Total spending (all categories)</option>}
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
      <AmountInput size="md" label="Monthly limit" value={amount} onChange={setAmount} currency={currency} error={error} autoFocus />
      <Select label="Warn me at" value={alert} onChange={(e) => setAlert(Number(e.target.value))}>
        {[50, 75, 80, 90, 100].map((p) => (
          <option key={p} value={p}>
            {p}% of the limit
          </option>
        ))}
      </Select>
      <p className="text-xs text-muted">
        Budgets repeat every month and count spending in {currency}. Transfers and owner drawings are not spending.
      </p>
      <Button type="submit" size="lg" fullWidth loading={save.isPending}>
        {existing ? "Save changes" : "Add budget"}
      </Button>
      {existing && (
        <Button variant="ghost" fullWidth className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirm(true)}>
          Remove budget
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        title="Remove this budget?"
        description="Your transactions are not affected."
        confirmLabel="Remove"
        destructive
        loading={del.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          if (!existing) return;
          try {
            await del.mutateAsync(existing.budget_id);
            toast.success("Budget removed");
            setConfirm(false);
            onDone();
          } catch (err) {
            toast.error(financeError(err));
          }
        }}
      />
    </form>
  );
}

export function BudgetsPage() {
  const { workspace, canEdit } = useWs();
  const [month, setMonth] = useState(() => toISODate(startOfMonth(new Date())));
  const progress = useBudgetProgress(month);
  const [editing, setEditing] = useState<BudgetProgress | "new" | null>(null);
  const list = progress.data ?? [];
  const total = list.find((b) => !b.category_id);
  const cats = list.filter((b) => b.category_id);
  const alerts = list.filter((b) => budgetState(b) !== "ok");
  const shift = (n: number) => setMonth(toISODate(addMonths(parseISODate(month), n)));

  return (
    <>
      <PageHeader
        title="Budgets"
        description={workspace.name}
        actions={
          canEdit && (
            <Button size="sm" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              Add budget
            </Button>
          )
        }
      />
      <div className="mb-4 flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft className="size-5" />
        </Button>
        <h2 className="min-w-40 text-center text-base font-semibold" aria-live="polite">
          {formatMonthLong(month)}
        </h2>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => shift(1)}>
          <ChevronRight className="size-5" />
        </Button>
      </div>

      {progress.isError ? (
        <ErrorState message={friendlyError(progress.error)} onRetry={() => progress.refetch()} />
      ) : progress.isPending ? (
        <Skeleton className="h-64 w-full rounded-card" />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={PiggyBank}
            title="No budgets yet"
            description="Set a monthly limit for total spending or for individual categories. LUMA warns you before you go over."
            action={
              canEdit && (
                <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
                  Create a budget
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <div className="space-y-4">
            {alerts.length > 0 && (
              <Card className="border-warning/30 bg-warning-soft/40 p-4" role="status">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <AlertTriangle className="size-4 text-warning" aria-hidden />
                  {alerts.filter((a) => budgetState(a) === "over").length > 0 ? "Over budget" : "Close to the limit"}
                </p>
                <p className="mt-0.5 text-sm text-muted">{alerts.map((a) => a.category_name).join(", ")}</p>
              </Card>
            )}
            {total && (
              <Card className="p-3">
                <BudgetRow b={total} onClick={canEdit ? () => setEditing(total) : undefined} />
              </Card>
            )}
          </div>
          {cats.length > 0 && (
            <Card className="divide-y divide-border p-2">
              {cats.map((b) => (
                <BudgetRow key={b.budget_id} b={b} onClick={canEdit ? () => setEditing(b) : undefined} />
              ))}
            </Card>
          )}
        </div>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New budget" : `Budget · ${editing?.category_name}`}>
        {editing !== null && (
          <BudgetForm
            key={editing === "new" ? "new" : editing.budget_id}
            existing={editing === "new" ? undefined : editing}
            taken={list.map((b) => b.category_id)}
            onDone={() => setEditing(null)}
          />
        )}
      </Dialog>
    </>
  );
}
