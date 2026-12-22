import { ArrowLeft, Coins, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { CURRENCIES } from "@/lib/currency";
import { formatDate, today } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { useWs } from "@/lib/wsQuery";
import { useAccounts } from "@/features/accounts/api";
import { useDeleteExchangeRate, useExchangeRates, useSaveExchangeRate, type ExchangeRate } from "./api";

/** Validates a typed rate: positive, at most 10 decimals, sent as an exact string. */
export function parseRate(input: string): { ok: true; value: string } | { ok: false; error: string } {
  const raw = input.replace(/[\s,]/g, "");
  if (!raw) return { ok: false, error: "Enter a rate." };
  const m = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m) return { ok: false, error: "Enter a number, e.g. 0.0031" };
  if ((m[2] ?? "").length > 10) return { ok: false, error: "Use at most 10 decimal places." };
  if (m[1]!.replace(/^0+/, "").length > 10) return { ok: false, error: "That rate is too large." };
  if (/^0*$/.test(m[1]! + (m[2] ?? ""))) return { ok: false, error: "The rate must be more than zero." };
  return { ok: true, value: raw };
}

function RateForm({ currencies, onDone }: { currencies: string[]; onDone: () => void }) {
  const { workspace } = useWs();
  const base = workspace.base_currency;
  const save = useSaveExchangeRate();
  const [currency, setCurrency] = useState(currencies[0] ?? "");
  const [rate, setRate] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseRate(rate);
    if (!parsed.ok) return setError(parsed.error);
    if (!date) return setError("Pick the date the rate applies from.");
    try {
      await save.mutateAsync({ currency, rate: parsed.value, effective_date: date, note: note.trim() || null });
      toast.success("Rate saved");
      onDone();
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(code === "23505" ? `There's already a ${currency} rate for ${formatDate(date)}. Delete it first to change it.` : financeError(err, "Couldn't save the rate."));
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
        {currencies.map((c) => (
          <option key={c} value={c}>
            {c} · {CURRENCIES.find((x) => x.code === c)?.name ?? c}
          </option>
        ))}
      </Select>
      <Field
        label={`1 ${currency} = how many ${base}?`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="e.g. 0.0031"
        value={rate}
        onChange={(e) => {
          setRate(e.target.value);
          setError(null);
        }}
        error={error}
        hint="Use the rate from your bank, card statement or money changer."
      />
      <Field label="Applies from" type="date" value={date} onChange={(e) => setDate(e.target.value)} hint="Reports use the latest rate on or before the end of the report period." />
      <Field label="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Maybank statement, December" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save rate
        </Button>
      </div>
    </form>
  );
}

export function ExchangeRatesPage() {
  const { workspace, canEdit } = useWs();
  const base = workspace.base_currency;
  const rates = useExchangeRates();
  const accounts = useAccounts();
  const del = useDeleteExchangeRate();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<ExchangeRate | null>(null);

  // Offer the workspace's own foreign currencies first, then the rest.
  const currencies = useMemo(() => {
    const used = [...new Set((accounts.data ?? []).map((a) => a.currency))].filter((c) => c !== base).sort();
    const rest = CURRENCIES.map((c) => c.code as string).filter((c) => c !== base && !used.includes(c));
    return [...used, ...rest];
  }, [accounts.data, base]);

  const grouped = useMemo(() => {
    const m = new Map<string, ExchangeRate[]>();
    for (const r of rates.data ?? []) m.set(r.currency, [...(m.get(r.currency) ?? []), r]);
    return [...m.entries()];
  }, [rates.data]);

  return (
    <>
      <Link to="/settings" className="-mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Settings
      </Link>
      <PageHeader
        title="Exchange rates"
        description={workspace.name}
        actions={
          canEdit && (
            <Button leftIcon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              Add rate
            </Button>
          )
        }
      />
      <Card className="mb-4 p-4 text-sm leading-relaxed text-muted">
        RULL never fetches or guesses exchange rates. Amounts stay in their own currency everywhere. A rate you enter here is used only when you
        choose <span className="font-medium text-fg">“All in {base}”</span> on the Reports page, and every report that uses one lists it.
      </Card>

      {rates.isError ? (
        <ErrorState message={friendlyError(rates.error)} onRetry={() => rates.refetch()} />
      ) : rates.isPending ? (
        <Card className="space-y-3 p-5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-full" />
        </Card>
      ) : grouped.length === 0 ? (
        <Card>
          <EmptyState icon={Coins} title="No rates yet" description={`Add one if you want reports that combine other currencies into ${base}.`} />
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([cur, list]) => (
            <Card key={cur}>
              <h2 className="px-5 pt-4 text-[15px] font-semibold">{cur}</h2>
              <ul className="divide-y divide-border px-5 pb-2">
                {list.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium tabular">
                        1 {r.currency} = {r.rate.toFixed(10).replace(/0+$/, "").replace(/\.$/, "")} {base}
                      </span>
                      <span className="block text-[13px] text-muted">
                        From {formatDate(r.effective_date)}
                        {r.note ? ` · ${r.note}` : ""}
                      </span>
                    </span>
                    {canEdit && (
                      <Button variant="ghost" size="icon" aria-label={`Delete ${r.currency} rate from ${formatDate(r.effective_date)}`} onClick={() => setDeleting(r)}>
                        <Trash2 className="size-[18px] text-muted" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add exchange rate">
        {adding && <RateForm currencies={currencies} onDone={() => setAdding(false)} />}
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        title="Delete this rate?"
        description="Reports that combined currencies with it will use an earlier rate, or leave that currency out if there is none."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync(deleting.id);
            toast.success("Rate deleted");
            setDeleting(null);
          } catch (e) {
            toast.error(friendlyError(e, "Couldn't delete the rate."));
          }
        }}
      />
    </>
  );
}
