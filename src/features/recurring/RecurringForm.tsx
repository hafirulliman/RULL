import { Pause, Play, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/ui/AmountInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { today } from "@/lib/dates";
import { financeError } from "@/lib/errors";
import { amountToInput, parseAmountInput } from "@/lib/money";
import { useAccounts } from "@/features/accounts/api";
import { useCategories } from "@/features/categories/api";
import type { TransactionType } from "@/features/transactions/api";
import { frequencyUnit, useRecurringAction, useSaveRecurring, type Frequency, type Recurring } from "./api";

export function RecurringForm({ existing, onDone }: { existing?: Recurring; onDone: () => void }) {
  const accounts = useAccounts();
  const categories = useCategories();
  const save = useSaveRecurring();
  const action = useRecurringAction();
  const usable = (accounts.data ?? []).filter((a) => !a.archived_at || a.id === existing?.account_id || a.id === existing?.transfer_account_id);

  const [type, setType] = useState<TransactionType>(existing?.type ?? "expense");
  const [accountId, setAccountId] = useState(existing?.account_id ?? usable[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(existing?.transfer_account_id ?? usable[1]?.id ?? "");
  const account = usable.find((a) => a.id === accountId);
  const toAccount = usable.find((a) => a.id === toAccountId);
  const currency = account?.currency ?? "MYR";
  const cross = type === "transfer" && toAccount && toAccount.currency !== currency;
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, currency) : "");
  const [received, setReceived] = useState(existing?.transfer_amount && toAccount ? amountToInput(existing.transfer_amount, toAccount.currency) : "");
  const [categoryId, setCategoryId] = useState(existing?.category_id ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? "monthly");
  const [interval, setInterval] = useState(String(existing?.interval_count ?? 1));
  const [start, setStart] = useState(existing?.start_date ?? today());
  const [end, setEnd] = useState(existing?.end_date ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const started = (existing?.occurrences_done ?? 0) > 0;

  const cats = (categories.data ?? []).filter((c) => type !== "transfer" && c.kind === type && (!c.archived_at || c.id === existing?.category_id));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const p = parseAmountInput(amount, currency);
    if (!p.ok) next.amount = p.error;
    let rv: string | null = null;
    if (type === "transfer") {
      if (!toAccount || toAccountId === accountId) next.toAccount = "Choose a different destination account.";
      if (cross && toAccount) {
        const r = parseAmountInput(received, toAccount.currency);
        if (!r.ok) next.received = r.error;
        else rv = r.value;
      }
    }
    if (!description.trim()) next.description = "Describe this payment, e.g. Rent or Netflix.";
    const n = Number(interval);
    if (!Number.isInteger(n) || n < 1 || n > 365) next.interval = "Enter a whole number from 1 to 365.";
    if (end && end < start) next.end = "End date must be after the start date.";
    setErrors(next);
    if (Object.keys(next).length || !p.ok) return;
    try {
      await save.mutateAsync({
        id: existing?.id,
        input: {
          type,
          account_id: accountId,
          transfer_account_id: type === "transfer" ? toAccountId : null,
          category_id: type === "transfer" ? null : categoryId || null,
          amount: p.value,
          transfer_amount: type === "transfer" ? rv : null,
          description: description.trim(),
          notes: null,
          frequency,
          interval_count: n,
          start_date: start,
          end_date: end || null,
        },
      });
      toast.success(existing ? "Schedule updated" : "Recurring transaction added");
      onDone();
    } catch (err) {
      setErrors({ form: financeError(err) });
    }
  }

  const [one, many] = frequencyUnit[frequency];

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 pb-5">
      <Segmented
        label="Type"
        value={type}
        onChange={(t) => {
          setType(t);
          setCategoryId("");
        }}
        options={[
          { value: "expense", label: "Expense", tone: "negative" },
          { value: "income", label: "Income", tone: "positive" },
          { value: "transfer", label: "Transfer" },
        ]}
      />
      <Field label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="e.g. Rent, Unifi, Salary" error={errors.description} />
      <AmountInput size="md" value={amount} onChange={setAmount} currency={currency} error={errors.amount} label="Amount each time" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={type === "transfer" ? "From account" : "Account"} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.currency}
            </option>
          ))}
        </Select>
        {type === "transfer" ? (
          <Select label="To account" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} error={errors.toAccount}>
            <option value="">Choose account</option>
            {usable.filter((a) => a.id !== accountId).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </Select>
        ) : (
          <Select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Uncategorised</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {cross && toAccount && (
        <AmountInput size="md" value={received} onChange={setReceived} currency={toAccount.currency} label={`Amount received in ${toAccount.name}`} error={errors.received} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Select label="Repeats" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </Select>
        <Field
          label={`Every … ${Number(interval) === 1 ? one : many}`}
          inputMode="numeric"
          value={interval}
          onChange={(e) => setInterval(e.target.value.replace(/\D/g, ""))}
          error={errors.interval}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="First payment"
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          disabled={started}
          hint={started ? "Fixed once payments are recorded" : undefined}
        />
        <Field label="Ends (optional)" type="date" value={end} onChange={(e) => setEnd(e.target.value)} error={errors.end} />
      </div>
      {errors.form && (
        <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
          {errors.form}
        </p>
      )}
      <Button type="submit" size="lg" fullWidth loading={save.isPending}>
        {existing ? "Save changes" : "Add recurring"}
      </Button>
      {existing && (
        <div className="grid grid-cols-2 gap-2 border-t border-border pt-4">
          <Button
            variant="ghost"
            leftIcon={existing.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            loading={action.isPending}
            onClick={async () => {
              try {
                await action.mutateAsync({ kind: "pause", id: existing.id, paused: !existing.paused });
                toast.success(existing.paused ? "Resumed" : "Paused");
                onDone();
              } catch (err) {
                toast.error(financeError(err));
              }
            }}
          >
            {existing.paused ? "Resume" : "Pause"}
          </Button>
          <Button variant="ghost" className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this schedule?"
        description="Transactions it already recorded are kept."
        confirmLabel="Delete"
        destructive
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!existing) return;
          try {
            await action.mutateAsync({ kind: "delete", id: existing.id });
            toast.success("Schedule deleted");
            setConfirmDelete(false);
            onDone();
          } catch (err) {
            toast.error(financeError(err));
          }
        }}
      />
    </form>
  );
}
