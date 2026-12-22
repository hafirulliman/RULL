import { Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { AmountInput } from "@/components/ui/AmountInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/cn";
import { today } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { amountToInput, parseAmountInput } from "@/lib/money";
import { accountTypeLabel, useAccounts } from "@/features/accounts/api";
import { useCategories } from "@/features/categories/api";
import { CategoryIcon } from "@/features/categories/icons";
import { Attachments } from "@/features/documents/Attachments";
import { reportUpload } from "@/features/documents/report";
import { useLinkDocument, useUploadFiles } from "@/features/documents/api";
import { useWs } from "@/lib/wsQuery";
import { useDeleteTransaction, useSaveTransaction, type TransactionType, type TransactionWithTags } from "./api";

export interface TransactionDefaults {
  type?: TransactionType;
  accountId?: string;
  amount?: string;
  date?: string;
  description?: string;
  /** Receipts to attach once the transaction is saved. */
  documentIds?: string[];
}

const typeOptions: { value: TransactionType; label: string; tone: "negative" | "positive" | "neutral" }[] = [
  { value: "expense", label: "Expense", tone: "negative" },
  { value: "income", label: "Income", tone: "positive" },
  { value: "transfer", label: "Transfer", tone: "neutral" },
];

export function parseTags(text: string): string[] {
  return text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export function TransactionForm({
  existing,
  defaults,
  onDone,
}: {
  existing?: TransactionWithTags;
  defaults?: TransactionDefaults;
  onDone: () => void;
}) {
  const accounts = useAccounts();
  const categories = useCategories();
  const save = useSaveTransaction();
  const del = useDeleteTransaction();
  const upload = useUploadFiles();
  const link = useLinkDocument();
  const { canEdit } = useWs();
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [attaching, setAttaching] = useState(false);

  const usable = useMemo(
    () =>
      (accounts.data ?? []).filter(
        (a) => !a.archived_at || a.id === existing?.account_id || a.id === existing?.transfer_account_id,
      ),
    [accounts.data, existing],
  );

  const firstAccount = defaults?.accountId ?? usable[0]?.id ?? "";
  const [type, setType] = useState<TransactionType>(existing?.type ?? defaults?.type ?? "expense");
  const [accountId, setAccountId] = useState(existing?.account_id ?? firstAccount);
  const [toAccountId, setToAccountId] = useState(
    existing?.transfer_account_id ?? usable.find((a) => a.id !== firstAccount)?.id ?? "",
  );
  const account = usable.find((a) => a.id === accountId);
  const toAccount = usable.find((a) => a.id === toAccountId);
  const currency = account?.currency ?? "MYR";
  const crossCurrency = type === "transfer" && !!toAccount && toAccount.currency !== currency;

  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, existing.currency) : defaults?.amount ? amountToInput(defaults.amount, currency) : "");
  const [received, setReceived] = useState(
    existing?.transfer_amount && toAccount ? amountToInput(existing.transfer_amount, toAccount.currency) : "",
  );
  const [categoryId, setCategoryId] = useState<string | null>(existing?.category_id ?? null);
  const [date, setDate] = useState(existing?.date ?? defaults?.date ?? today());
  const [description, setDescription] = useState(existing?.description ?? defaults?.description ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [tagsText, setTagsText] = useState((existing?.tags ?? []).join(", "));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const kindCategories = (categories.data ?? []).filter(
    (c) => type !== "transfer" && c.kind === type && (!c.archived_at || c.id === existing?.category_id),
  );
  const selectedCategory = kindCategories.find((c) => c.id === categoryId);

  function changeType(t: TransactionType) {
    setType(t);
    setCategoryId(null);
    setErrors({});
    if (t === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setToAccountId(usable.find((a) => a.id !== accountId)?.id ?? "");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!account) next.account = "Choose an account.";
    const parsed = parseAmountInput(amount, currency);
    if (!parsed.ok) next.amount = parsed.error;
    let receivedValue: string | null = null;
    if (type === "transfer") {
      if (!toAccount) next.toAccount = "Choose where the money goes.";
      else if (toAccount.id === accountId) next.toAccount = "Choose a different account.";
      if (crossCurrency && toAccount) {
        const r = parseAmountInput(received, toAccount.currency);
        if (!r.ok) next.received = r.error;
        else receivedValue = r.value;
      }
    }
    if (!date) next.date = "Choose a date.";
    if (description.length > 200) next.description = "Use 200 characters or fewer.";
    setErrors(next);
    if (Object.keys(next).length || !parsed.ok) return;

    const desc =
      description.trim() ||
      (type === "transfer"
        ? `Transfer to ${toAccount?.name ?? "account"}`
        : selectedCategory?.name ?? (type === "income" ? "Income" : "Expense"));

    try {
      const saved = await save.mutateAsync({
        id: existing?.id,
        input: {
          type,
          account_id: accountId,
          transfer_account_id: type === "transfer" ? toAccountId : null,
          category_id: type === "transfer" ? null : categoryId,
          amount: parsed.value,
          transfer_amount: type === "transfer" ? receivedValue : null,
          date,
          description: desc,
          notes: notes.trim() || null,
          tags: parseTags(tagsText),
        },
      });
      toast.success(existing ? "Transaction updated" : "Transaction added");

      // Receipts: the transaction is already saved; report attachment problems
      // separately so nothing is silently lost.
      setAttaching(true);
      try {
        for (const documentId of defaults?.documentIds ?? []) {
          await link.mutateAsync({ documentId, transactionId: saved.id, link: true });
        }
        if (pendingFiles.length) {
          const r = await upload.mutateAsync({
            files: pendingFiles,
            linkTransactionId: saved.id,
            newDocument: {
              doc_type: "receipt",
              title: desc.slice(0, 120),
              document_date: date,
              ...(type !== "transfer" ? { total: parsed.value as unknown as number, currency } : {}),
            },
          });
          reportUpload(r, "receipt file");
        }
      } catch (err) {
        toast.error(`Saved, but a receipt couldn't be attached: ${friendlyError(err)}`);
      } finally {
        setAttaching(false);
      }
      onDone();
    } catch (err) {
      setErrors({ form: financeError(err) });
    }
  }

  if (!accounts.isPending && usable.length === 0) {
    return (
      <div className="space-y-4 pb-5 text-center">
        <p className="text-sm text-muted">Add an account first — every transaction belongs to an account.</p>
        <Link to="/accounts" onClick={onDone}>
          <Button fullWidth>Add an account</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5 pb-5">
      <Segmented label="Transaction type" value={type} onChange={changeType} options={typeOptions} />

      <AmountInput
        value={amount}
        onChange={setAmount}
        currency={currency}
        error={errors.amount}
        label={type === "transfer" ? "Amount sent" : "Amount"}
        autoFocus={!existing}
      />

      <div className={cn("grid gap-3", type === "transfer" && "sm:grid-cols-2")}>
        <Select
          label={type === "transfer" ? "From account" : "Account"}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          error={errors.account}
        >
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.currency}
            </option>
          ))}
        </Select>
        {type === "transfer" && (
          <Select label="To account" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} error={errors.toAccount}>
            <option value="" disabled>
              Choose account
            </option>
            {usable
              .filter((a) => a.id !== accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {accountTypeLabel[a.type]} · {a.currency}
                </option>
              ))}
          </Select>
        )}
      </div>

      {crossCurrency && toAccount && (
        <div className="space-y-2 rounded-2xl bg-surface p-3.5">
          <AmountInput
            size="md"
            value={received}
            onChange={setReceived}
            currency={toAccount.currency}
            label={`Amount received in ${toAccount.name}`}
            error={errors.received}
          />
          <p className="text-xs text-muted">
            Different currencies: enter exactly what arrived. RULL never converts amounts automatically.
          </p>
        </div>
      )}

      {type === "transfer" ? (
        <p className="rounded-xl bg-surface px-3.5 py-2.5 text-sm text-muted">
          Transfers move money between your accounts. They are not counted as income or spending.
        </p>
      ) : (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Category</legend>
          <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {kindCategories.map((c) => {
              const active = c.id === categoryId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(active ? null : c.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs font-medium leading-tight transition-colors",
                    active ? "border-brand bg-brand-soft text-fg" : "border-border hover:bg-surface",
                  )}
                >
                  <CategoryIcon icon={c.icon} color={c.color} className="size-8" />
                  <span className="line-clamp-2">{c.name}</span>
                </button>
              );
            })}
          </div>
          {kindCategories.length === 0 && (
            <p className="text-sm text-muted">
              No {type} categories.{" "}
              <Link to="/settings/categories" onClick={onDone} className="font-medium text-brand-ink">
                Add one
              </Link>
            </p>
          )}
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} max="2200-12-31" />
        <Field
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={type === "transfer" ? `Transfer to ${toAccount?.name ?? "…"}` : selectedCategory?.name ?? "e.g. Lunch at Nasi Kandar"}
          maxLength={200}
          error={errors.description}
        />
      </div>

      <Field label="Tags" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="e.g. trip, work" hint="Separate tags with commas." />
      <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Optional" />

      <Attachments
        transactionId={existing?.id}
        preLinkedIds={defaults?.documentIds ?? []}
        pending={pendingFiles}
        onPendingChange={setPendingFiles}
        canEdit={canEdit}
      />

      {errors.form && (
        <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
          {errors.form}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {existing && (
          <Button variant="ghost" className="text-negative sm:mr-auto" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        )}
        <Button type="submit" size="lg" loading={save.isPending || attaching} className="sm:ml-auto sm:min-w-40">
          {existing ? "Save changes" : "Add transaction"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this transaction?"
        description="Account balances and reports will update. Attached receipts are kept in Receipts. This can't be undone."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!existing) return;
          try {
            await del.mutateAsync(existing.id);
            toast.success("Transaction deleted");
            setConfirmDelete(false);
            onDone();
          } catch (err) {
            toast.error(financeError(err, "Couldn't delete the transaction."));
          }
        }}
      />
    </form>
  );
}
