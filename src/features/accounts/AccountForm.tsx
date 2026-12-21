import { Archive, ArchiveRestore, ArrowLeftRight, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { AmountInput } from "@/components/ui/AmountInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import { CURRENCIES } from "@/lib/currency";
import { today } from "@/lib/dates";
import { financeError } from "@/lib/errors";
import { amountToInput, fromUnits, parseAmountInput, toUnits } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import {
  accountTypeLabel,
  accountTypeOrder,
  useArchiveAccount,
  useDeleteAccount,
  useSaveAccount,
  type AccountType,
  type AccountWithBalance,
} from "./api";

export const isLiability = (t: AccountType) => t === "credit_card" || t === "loan";

export function AccountForm({ existing, onDone }: { existing?: AccountWithBalance; onDone: () => void }) {
  const { workspace } = useWs();
  const save = useSaveAccount();
  const archive = useArchiveAccount();
  const del = useDeleteAccount();

  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState<AccountType>(existing?.type ?? (workspace.kind === "business" ? "bank" : "bank"));
  const [currency, setCurrency] = useState(existing?.currency ?? workspace.base_currency);
  const initialOpening = existing ? toUnits(existing.opening_balance) : 0n;
  const [opening, setOpening] = useState(() => {
    if (!existing) return "";
    const v = isLiability(existing.type) ? -initialOpening : initialOpening;
    return v === 0n ? "" : amountToInput(fromUnits(v), existing.currency);
  });
  const [openingDate, setOpeningDate] = useState(existing?.opening_date ?? today());
  const [includeInTotal, setIncludeInTotal] = useState(existing?.include_in_total ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const locked = (existing?.transaction_count ?? 0) > 0;
  const liability = isLiability(type);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Give the account a name.";
    const parsed = opening.trim() === "" ? ({ ok: true, value: "0" } as const) : parseAmountInput(opening, currency, { allowZero: true, allowNegative: !liability });
    if (!parsed.ok) next.opening = parsed.error;
    setErrors(next);
    if (Object.keys(next).length || !parsed.ok) return;
    // Liabilities are stored as negative balances (money owed).
    const value = liability && parsed.value !== "0" ? `-${parsed.value.replace(/^-/, "")}` : parsed.value;
    try {
      await save.mutateAsync({
        id: existing?.id,
        input: { name: name.trim(), type, currency, opening_balance: value, opening_date: openingDate, include_in_total: includeInTotal },
      });
      toast.success(existing ? "Account updated" : "Account added");
      onDone();
    } catch (err) {
      setErrors({ form: financeError(err, "Couldn't save the account.") });
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 pb-5">
      <Field label="Account name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} error={errors.name} placeholder="e.g. Maybank Savings" />
      <div className="grid grid-cols-2 gap-3">
        <Select label="Type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {accountTypeOrder.map((t) => (
            <option key={t} value={t}>
              {accountTypeLabel[t]}
            </option>
          ))}
        </Select>
        <Select
          label="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          disabled={locked}
          hint={locked ? "Fixed once used" : undefined}
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </Select>
      </div>
      <AmountInput
        size="md"
        value={opening}
        onChange={setOpening}
        currency={currency}
        allowNegative={!liability}
        label={liability ? "Amount owed at start" : "Opening balance"}
        error={errors.opening}
      />
      <p className="-mt-2 text-xs text-muted">
        {liability
          ? "What you owed on the start date. Spending on this account increases what you owe; payments into it reduce it."
          : "The balance on the start date. Leave empty for zero."}
      </p>
      <Field label="Balance as of" type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} />
      <Toggle
        checked={includeInTotal}
        onChange={setIncludeInTotal}
        label="Include in total balance"
        description="Turn off for accounts you only want to track."
      />

      {errors.form && (
        <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
          {errors.form}
        </p>
      )}

      <Button type="submit" size="lg" fullWidth loading={save.isPending}>
        {existing ? "Save changes" : "Add account"}
      </Button>

      {existing && (
        <div className="grid gap-2 border-t border-border pt-4">
          <Link to={`/transactions?account=${existing.id}`} onClick={onDone}>
            <Button variant="ghost" fullWidth leftIcon={<ArrowLeftRight className="size-4" />}>
              View transactions ({existing.transaction_count})
            </Button>
          </Link>
          <Button
            variant="ghost"
            fullWidth
            loading={archive.isPending}
            leftIcon={existing.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            onClick={async () => {
              try {
                await archive.mutateAsync({ id: existing.id, archived: !existing.archived_at });
                toast.success(existing.archived_at ? "Account restored" : "Account archived");
                onDone();
              } catch (err) {
                toast.error(financeError(err));
              }
            }}
          >
            {existing.archived_at ? "Restore account" : "Archive account"}
          </Button>
          {!locked && (
            <Button variant="ghost" fullWidth className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
              Delete account
            </Button>
          )}
          {locked && !existing.archived_at && (
            <p className="text-center text-xs text-muted">Accounts with transactions can be archived, not deleted, so history is kept.</p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${existing?.name}?`}
        description="This account has no transactions. Any recurring schedules using it will also be removed."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!existing) return;
          try {
            await del.mutateAsync(existing.id);
            toast.success("Account deleted");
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
