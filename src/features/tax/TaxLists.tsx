import { CheckCircle2, CircleDashed, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/ui/AmountInput";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { amountToInput, formatMoney, parseAmountInput, sumAmounts } from "@/lib/money";
import { useMemberships } from "@/features/workspaces/api";
import { fetchBusinessProfit, useEvidenceDocuments, useLinkClaimDocument, useTaxRow, type TaxClaim, type TaxIncome, type TaxPayment, type TaxYear } from "./api";
import { reliefApplies, type TaxProfile } from "./engine";
import type { Relief, RuleDefinition } from "./rules";

const MYR = "MYR";
const money = (v: string | number) => formatMoney(v, MYR);

export const incomeKindLabel: Record<TaxIncome["kind"], string> = {
  employment: "Employment",
  business: "Business",
  rental: "Rental",
  interest: "Interest",
  dividend: "Dividends",
  pension: "Pension / annuity",
  other: "Other",
};
const incomeKindHelp: Partial<Record<TaxIncome["kind"], string>> = {
  employment: "Use the yearly total from your employer's EA form, not what reached your bank account.",
  business: "Enter your adjusted business income: profit after adding back expenses that aren't tax-deductible and taking off capital allowances.",
  dividend: "Many Malaysian dividends are tax-exempt. Only enter dividend income that is taxable.",
};

export const paymentKindLabel: Record<TaxPayment["kind"], string> = {
  pcb: "PCB / MTD (monthly tax deduction)",
  instalment: "Instalments (CP500)",
  zakat: "Zakat / fitrah",
  other: "Other tax paid",
};

function Row({ title, sub, amount, actions, muted }: { title: ReactNode; sub?: ReactNode; amount: ReactNode; actions?: ReactNode; muted?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] font-medium", muted && "text-muted")}>{title}</span>
        {sub && <span className="block truncate text-[13px] text-muted">{sub}</span>}
      </span>
      <span className="shrink-0 text-[15px] font-medium tabular">{amount}</span>
      {actions}
    </li>
  );
}

function RowActions({ onEdit, onDelete, label, disabled }: { onEdit: () => void; onDelete: () => void; label: string; disabled?: boolean }) {
  if (disabled) return null;
  return (
    <span className="-mr-2 flex shrink-0">
      <Button variant="ghost" size="icon" aria-label={`Edit ${label}`} onClick={onEdit}>
        <Pencil className="size-4 text-muted" />
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Delete ${label}`} onClick={onDelete}>
        <Trash2 className="size-4 text-muted" />
      </Button>
    </span>
  );
}

function useDelete(table: "tax_income_items" | "tax_relief_claims" | "tax_payments", what: string) {
  const { remove } = useTaxRow(table);
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const dialog = (
    <ConfirmDialog
      open={!!target}
      title={`Delete this ${what}?`}
      description={target?.label}
      confirmLabel="Delete"
      destructive
      loading={remove.isPending}
      onClose={() => setTarget(null)}
      onConfirm={async () => {
        try {
          await remove.mutateAsync(target!.id);
          setTarget(null);
          toast.success("Deleted");
        } catch (e) {
          toast.error(friendlyError(e, "Couldn't delete."));
        }
      }}
    />
  );
  return { ask: setTarget, dialog };
}

/* ------------------------------------------------------------------ Income */

function IncomeForm({ year, existing, onDone }: { year: TaxYear; existing?: TaxIncome; onDone: () => void }) {
  const { save } = useTaxRow("tax_income_items");
  const memberships = useMemberships();
  const businesses = (memberships.data ?? []).filter((m) => m.workspace.kind === "business");
  const [kind, setKind] = useState<TaxIncome["kind"]>(existing?.kind ?? "employment");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, MYR) : "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [source, setSource] = useState<{ ws: string; from: string; to: string } | null>(
    existing?.source_workspace_id ? { ws: existing.source_workspace_id, from: existing.source_from ?? "", to: existing.source_to ?? "" } : null,
  );
  const [fromRull, setFromRull] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ya = year.year_of_assessment;

  async function startFromBusiness(wsId: string) {
    const m = businesses.find((b) => b.workspace.id === wsId);
    if (!m) return;
    try {
      const rows = await fetchBusinessProfit(wsId, ya);
      const myr = rows.find((r) => r.currency === MYR);
      const others = rows.filter((r) => r.currency !== MYR).map((r) => r.currency);
      const net = myr ? String(myr.net) : "0";
      const negative = net.startsWith("-");
      setAmount(negative ? "0" : amountToInput(net, MYR));
      setDescription((d) => d || m.workspace.name);
      setSource({ ws: wsId, from: `${ya}-01-01`, to: `${ya}-12-31` });
      setFromRull(
        `${m.workspace.name}: net profit for 1 Jan – 31 Dec ${ya} was ${money(net)}${negative ? " (a loss, so 0 is entered)" : ""}. ` +
          "This is your bookkeeping profit, not yet your adjusted income. Change the figure if your accountant's computation differs." +
          (others.length ? ` Amounts in ${others.join(", ")} were not included.` : ""),
      );
    } catch (e) {
      setError(friendlyError(e, "Couldn't read that workspace."));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseAmountInput(amount, MYR, { allowZero: true });
    if (!parsed.ok) return setError(parsed.error);
    if (!description.trim()) return setError("Add a short description, e.g. the employer's name.");
    try {
      await save.mutateAsync({
        id: existing?.id,
        values: {
          ...(existing ? {} : { tax_year_id: year.id }),
          kind,
          description: description.trim(),
          amount: parsed.value,
          notes: notes.trim() || null,
          source_workspace_id: kind === "business" ? (source?.ws ?? null) : null,
          source_from: kind === "business" ? (source?.from ?? null) : null,
          source_to: kind === "business" ? (source?.to ?? null) : null,
        },
      });
      toast.success(existing ? "Income updated" : "Income added");
      onDone();
    } catch (err) {
      setError(financeError(err, "Couldn't save."));
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Select label="Type of income" value={kind} onChange={(e) => setKind(e.target.value as TaxIncome["kind"])}>
        {(Object.keys(incomeKindLabel) as TaxIncome["kind"][]).map((k) => (
          <option key={k} value={k}>
            {incomeKindLabel[k]}
          </option>
        ))}
      </Select>
      {incomeKindHelp[kind] && <p className="-mt-2 text-[13px] text-muted">{incomeKindHelp[kind]}</p>}
      {kind === "business" && businesses.length > 0 && (
        <Select label="Start from a RULL business (optional)" value="" onChange={(e) => e.target.value && startFromBusiness(e.target.value)}>
          <option value="">Choose…</option>
          {businesses.map((b) => (
            <option key={b.workspace.id} value={b.workspace.id}>
              {b.workspace.name}
            </option>
          ))}
        </Select>
      )}
      {fromRull && <p className="rounded-xl bg-surface px-3 py-2 text-[13px] leading-relaxed text-muted" role="status">{fromRull}</p>}
      <Field label="Description" value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Employer name" />
      <AmountInput label={`Amount for ${ya - 0}`} value={amount} onChange={(v) => { setAmount(v); setError(null); }} currency={MYR} error={error} size="md" />
      <Textarea label="Notes (optional)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} rows={2} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={save.isPending}>Save</Button>
      </div>
    </form>
  );
}

export function IncomeSection({ year, incomes, locked }: { year: TaxYear; incomes: TaxIncome[]; locked: boolean }) {
  const [editing, setEditing] = useState<TaxIncome | "new" | null>(null);
  const del = useDelete("tax_income_items", "income");
  return (
    <Card>
      <CardHeader
        title="Income"
        description={`Earned in ${year.year_of_assessment}`}
        action={!locked && <Button size="sm" variant="secondary" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Add</Button>}
      />
      <div className="px-5 pb-2">
        {incomes.length === 0 ? (
          <p className="py-4 text-sm text-muted">No income added yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {incomes.map((i) => (
              <Row
                key={i.id}
                title={i.description}
                sub={`${incomeKindLabel[i.kind]}${i.source_workspace_id ? " · from RULL business" : ""}`}
                amount={money(i.amount)}
                actions={<RowActions label={i.description} disabled={locked} onEdit={() => setEditing(i)} onDelete={() => del.ask({ id: i.id, label: `${i.description} · ${money(i.amount)}` })} />}
              />
            ))}
            <Row title="Total" amount={money(sumAmounts(incomes.map((i) => i.amount)))} muted />
          </ul>
        )}
      </div>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add income" : "Edit income"}>
        {editing && <IncomeForm year={year} existing={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Dialog>
      {del.dialog}
    </Card>
  );
}

/* ----------------------------------------------------------------- Reliefs */

function limitText(r: Relief): string {
  if (r.kind === "automatic") return `Given automatically: ${money(r.cap!)}`;
  if (r.kind === "per_unit") return `${money(r.perUnit!)} each`;
  if (r.capPercentOfAggregate) return `Up to ${r.capPercentOfAggregate}% of aggregate income${r.cap ? `, max ${money(r.cap)}` : ""}`;
  return r.cap ? `Up to ${money(r.cap)}` : "Amount spent";
}

function ClaimForm({ year, relief, existing, onDone }: { year: TaxYear; relief: Relief; existing?: TaxClaim; onDone: () => void }) {
  const { save } = useTaxRow("tax_relief_claims");
  const link = useLinkClaimDocument();
  const memberships = useMemberships();
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, MYR) : "");
  const [units, setUnits] = useState(String(existing?.units ?? 1));
  const [description, setDescription] = useState(existing?.description ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [confirmed, setConfirmed] = useState(existing?.confirmed ?? false);
  const [error, setError] = useState<string | null>(null);
  const [docWs, setDocWs] = useState<string>(memberships.data?.[0]?.workspace.id ?? "");
  const [docIds, setDocIds] = useState<Set<string>>(new Set(existing?.documents.map((d) => d.document_id) ?? []));
  const docs = useEvidenceDocuments(docWs || memberships.data?.[0]?.workspace.id, year.year_of_assessment);
  const perUnit = relief.kind === "per_unit";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let amountValue = "0";
    let unitsValue: number | null = null;
    if (perUnit) {
      const n = Number(units);
      if (!Number.isInteger(n) || n < 1 || n > 99) return setError(`Enter how many (${relief.unitLabel ?? "items"}), 1–99.`);
      unitsValue = n;
    } else {
      const parsed = parseAmountInput(amount, MYR);
      if (!parsed.ok) return setError(parsed.error);
      amountValue = parsed.value;
    }
    try {
      const id = await save.mutateAsync({
        id: existing?.id,
        values: {
          ...(existing ? {} : { tax_year_id: year.id, relief_code: relief.code }),
          amount: amountValue,
          units: unitsValue,
          description: description.trim() || null,
          notes: notes.trim() || null,
          confirmed,
        },
      });
      // Sync evidence links.
      const before = new Set(existing?.documents.map((d) => d.document_id) ?? []);
      const wsOf = new Map((docs.data ?? []).map((d) => [d.id!, d.workspace_id!]));
      for (const d of docIds) if (!before.has(d) && wsOf.has(d)) await link.mutateAsync({ claimId: id, documentId: d, workspaceId: wsOf.get(d)!, link: true });
      for (const d of before) if (!docIds.has(d)) await link.mutateAsync({ claimId: id, documentId: d, workspaceId: "", link: false });
      toast.success(existing ? "Claim updated" : "Claim added");
      onDone();
    } catch (err) {
      setError(financeError(err, "Couldn't save the claim."));
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="rounded-xl bg-surface px-3 py-2.5 text-[13px] leading-relaxed text-muted">
        <p className="font-medium text-fg">{limitText(relief)}</p>
        {relief.help && <p className="mt-1">{relief.help}</p>}
        {relief.evidence && <p className="mt-1">Keep: {relief.evidence}</p>}
      </div>
      {perUnit ? (
        <Field label={`How many (${relief.unitLabel ?? "items"})`} inputMode="numeric" value={units} onChange={(e) => { setUnits(e.target.value); setError(null); }} error={error} />
      ) : (
        <AmountInput label="Amount" value={amount} onChange={(v) => { setAmount(v); setError(null); }} currency={MYR} error={error} size="md" />
      )}
      <Field label="Description (optional)" value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Clinic, school or receipt number" />
      <div className="space-y-2">
        <p className="text-sm font-medium">Evidence (optional)</p>
        {(memberships.data?.length ?? 0) > 1 && (
          <Select size="sm" aria-label="Receipts from" value={docWs} onChange={(e) => setDocWs(e.target.value)}>
            {memberships.data!.map((m) => (
              <option key={m.workspace.id} value={m.workspace.id}>Receipts in {m.workspace.name}</option>
            ))}
          </Select>
        )}
        <div className="max-h-44 overflow-y-auto rounded-xl border border-border">
          {(docs.data ?? []).length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-muted">No receipts around {year.year_of_assessment}. Add them in Receipts, then link them here.</p>
          ) : (
            (docs.data ?? []).map((d) => (
              <label key={d.id} className="flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 last:border-0">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-brand)]"
                  checked={docIds.has(d.id!)}
                  onChange={(e) => {
                    const next = new Set(docIds);
                    if (e.target.checked) next.add(d.id!);
                    else next.delete(d.id!);
                    setDocIds(next);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-sm">{d.title || "Untitled"}</span>
                <span className="shrink-0 text-xs text-muted">{formatDate(d.document_date!)}</span>
              </label>
            ))
          )}
        </div>
      </div>
      <Textarea label="Notes (optional)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} rows={2} />
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-brand)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span className="text-sm">
          <span className="font-medium">I qualify for this relief and keep the evidence.</span>
          <span className="block text-[13px] text-muted">Only confirmed claims count in the estimate. LHDN may ask for the evidence for up to 7 years.</span>
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={save.isPending || link.isPending}>Save claim</Button>
      </div>
    </form>
  );
}

export function ReliefSection({ year, rules, profile, claims, locked }: { year: TaxYear; rules: RuleDefinition | null; profile: TaxProfile; claims: TaxClaim[]; locked: boolean }) {
  const [editing, setEditing] = useState<{ relief: Relief; claim?: TaxClaim } | null>(null);
  const del = useDelete("tax_relief_claims", "claim");
  const byCode = useMemo(() => {
    const m = new Map<string, TaxClaim[]>();
    for (const c of claims) m.set(c.relief_code, [...(m.get(c.relief_code) ?? []), c]);
    return m;
  }, [claims]);

  if (!rules) {
    return (
      <Card>
        <CardHeader title="Reliefs and deductions" />
        <p className="px-5 pb-5 pt-2 text-sm text-muted">
          The relief checklist appears once RULL has the LHDN rules for YA {year.year_of_assessment}, checked against official sources. You can already add income and tax paid.
        </p>
      </Card>
    );
  }

  const visible = rules.reliefs.filter((r) => reliefApplies(r, profile) || byCode.has(r.code));
  const sections = [...new Set(visible.map((r) => r.section ?? "Reliefs"))];
  const orphan = claims.filter((c) => !rules.reliefs.some((r) => r.code === c.relief_code));

  return (
    <Card>
      <CardHeader title="Reliefs and deductions" description="Tick what applies to you. Limits are applied for you in the estimate." />
      <div className="px-5 pb-3">
        {profile.residency === "non_resident" && <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-[13px] text-muted">Non-residents can't claim personal reliefs.</p>}
        {sections.map((s) => (
          <div key={s} className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{s}</h3>
            <ul className="divide-y divide-border">
              {visible.filter((r) => (r.section ?? "Reliefs") === s).map((r) => {
                const lines = byCode.get(r.code) ?? [];
                const total = sumAmounts(lines.filter((l) => l.confirmed).map((l) => l.amount));
                const unitCount = lines.filter((l) => l.confirmed).reduce((n, l) => n + (l.units ?? 0), 0);
                return (
                  <li key={r.code} className="py-3" data-relief={r.code}>
                    <div className="flex items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium">
                          {r.ref && <span className="mr-1.5 text-muted">{r.ref}</span>}
                          {r.label}
                        </span>
                        <span className="block text-[13px] text-muted">{limitText(r)}</span>
                      </span>
                      {r.kind === "automatic" ? (
                        reliefApplies(r, profile) ? <Badge tone="positive">Included</Badge> : <Badge>Not applicable</Badge>
                      ) : (
                        <>
                          {lines.some((l) => l.confirmed) && (
                            <span className="shrink-0 text-[15px] font-medium tabular">{r.kind === "per_unit" ? `${unitCount} ${r.unitLabel ?? ""}` : money(total)}</span>
                          )}
                          {!locked && reliefApplies(r, profile) && (
                            <Button size="sm" variant="ghost" className="-my-1 size-11 shrink-0 px-0" aria-label={`Add claim: ${r.label}`} onClick={() => setEditing({ relief: r })}>
                              <Plus className="size-4" />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                    {lines.length > 0 && (
                      <ul className="mt-1.5 space-y-1 pl-3">
                        {lines.map((c) => (
                          <li key={c.id} className="flex items-center gap-2 text-[13px]">
                            {c.confirmed ? <CheckCircle2 className="size-4 shrink-0 text-positive" aria-label="Confirmed" /> : <CircleDashed className="size-4 shrink-0 text-subtle" aria-label="Not confirmed" />}
                            <span className={cn("min-w-0 flex-1 truncate", !c.confirmed && "text-muted")}>
                              {c.description || (r.kind === "per_unit" ? `${c.units} ${r.unitLabel ?? ""}` : "Claim")}
                              {!c.confirmed && " · not confirmed"}
                            </span>
                            {c.documents.length > 0 && (
                              <span className="flex items-center gap-0.5 text-muted" role="img" aria-label={`${c.documents.length} receipt${c.documents.length === 1 ? "" : "s"} linked`}>
                                <Paperclip className="size-3.5" />
                                {c.documents.length}
                              </span>
                            )}
                            {r.kind !== "per_unit" && <span className="tabular">{money(c.amount)}</span>}
                            <RowActions label={`${r.label} claim`} disabled={locked} onEdit={() => setEditing({ relief: r, claim: c })} onDelete={() => del.ask({ id: c.id, label: `${r.label}${c.description ? ` · ${c.description}` : ""}` })} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {orphan.length > 0 && (
          <p className="mt-4 rounded-xl bg-surface px-3 py-2 text-[13px] text-muted">
            {orphan.length} claim{orphan.length === 1 ? " uses a relief" : "s use reliefs"} not in the YA {year.year_of_assessment} rules and {orphan.length === 1 ? "is" : "are"} not counted.
          </p>
        )}
      </div>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing?.relief.label ?? "Claim"}>
        {editing && <ClaimForm year={year} relief={editing.relief} existing={editing.claim} onDone={() => setEditing(null)} />}
      </Dialog>
      {del.dialog}
    </Card>
  );
}

/* ---------------------------------------------------------------- Payments */

function PaymentForm({ year, existing, onDone }: { year: TaxYear; existing?: TaxPayment; onDone: () => void }) {
  const { save } = useTaxRow("tax_payments");
  const [kind, setKind] = useState<TaxPayment["kind"]>(existing?.kind ?? "pcb");
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, MYR) : "");
  const [paidOn, setPaidOn] = useState(existing?.paid_on ?? "");
  const [reference, setReference] = useState(existing?.reference ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseAmountInput(amount, MYR);
    if (!parsed.ok) return setError(parsed.error);
    try {
      await save.mutateAsync({
        id: existing?.id,
        values: { ...(existing ? {} : { tax_year_id: year.id }), kind, amount: parsed.value, paid_on: paidOn || null, reference: reference.trim() || null, notes: notes.trim() || null },
      });
      toast.success(existing ? "Payment updated" : "Payment added");
      onDone();
    } catch (err) {
      setError(financeError(err, "Couldn't save."));
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Select label="Type" value={kind} onChange={(e) => setKind(e.target.value as TaxPayment["kind"])}>
        {(Object.keys(paymentKindLabel) as TaxPayment["kind"][]).map((k) => (
          <option key={k} value={k}>{paymentKindLabel[k]}</option>
        ))}
      </Select>
      {kind === "pcb" && <p className="-mt-2 text-[13px] text-muted">Your EA form shows the total PCB deducted by your employer for the year.</p>}
      <AmountInput label="Amount" value={amount} onChange={(v) => { setAmount(v); setError(null); }} currency={MYR} error={error} size="md" />
      <Field label="Date paid (optional)" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
      <Field label="Reference (optional)" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="e.g. receipt number" />
      <Textarea label="Notes (optional)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} rows={2} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={save.isPending}>Save</Button>
      </div>
    </form>
  );
}

export function PaymentSection({ year, payments, locked }: { year: TaxYear; payments: TaxPayment[]; locked: boolean }) {
  const [editing, setEditing] = useState<TaxPayment | "new" | null>(null);
  const del = useDelete("tax_payments", "payment");
  return (
    <Card>
      <CardHeader
        title="Tax paid and zakat"
        description="PCB, instalments and zakat for this year"
        action={!locked && <Button size="sm" variant="secondary" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Add</Button>}
      />
      <div className="px-5 pb-2">
        {payments.length === 0 ? (
          <p className="py-4 text-sm text-muted">Nothing added yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {payments.map((p) => (
              <Row
                key={p.id}
                title={paymentKindLabel[p.kind]}
                sub={[p.paid_on && formatDate(p.paid_on), p.reference].filter(Boolean).join(" · ") || undefined}
                amount={money(p.amount)}
                actions={<RowActions label={paymentKindLabel[p.kind]} disabled={locked} onEdit={() => setEditing(p)} onDelete={() => del.ask({ id: p.id, label: `${paymentKindLabel[p.kind]} · ${money(p.amount)}` })} />}
              />
            ))}
          </ul>
        )}
      </div>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add tax paid" : "Edit tax paid"}>
        {editing && <PaymentForm year={year} existing={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Dialog>
      {del.dialog}
    </Card>
  );
}
