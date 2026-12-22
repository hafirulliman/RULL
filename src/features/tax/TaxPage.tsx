import { AlertTriangle, ExternalLink, FileCheck2, Lock, Plus, Scale, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { formatDate, today } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { formatMoney, toUnits } from "@/lib/money";
import { pickRuleSet, useCreateTaxYear, useDeleteTaxYear, useRuleSets, useTaxYearDetail, useTaxYears, useUpdateTaxYear, type RuleSet, type TaxYear } from "./api";
import { calculateTax, type TaxProfile, type TaxResult } from "./engine";
import { IncomeSection, PaymentSection, ReliefSection } from "./TaxLists";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

const money = (v: string | number) => formatMoney(v);

function profileOf(y: TaxYear): TaxProfile {
  return {
    residency: y.residency,
    maritalStatus: y.marital_status,
    isDisabled: y.is_disabled,
    spouseNoIncome: y.spouse_no_income,
    spouseDisabled: y.spouse_disabled,
  };
}

/* ----------------------------------------------------------------- Profile */

function ProfileSection({ year, locked }: { year: TaxYear; locked: boolean }) {
  const update = useUpdateTaxYear();
  const set = async (patch: Partial<TaxYear>) => {
    try {
      await update.mutateAsync({ id: year.id, patch });
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't save."));
    }
  };
  const married = year.marital_status === "married";
  return (
    <Card>
      <CardHeader title="Your situation" description={`For YA ${year.year_of_assessment}. Only you can see this.`} />
      <fieldset disabled={locked} className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <Select label="Tax residence" value={year.residency} onChange={(e) => set({ residency: e.target.value as TaxYear["residency"] })}>
            <option value="resident">Resident in Malaysia</option>
            <option value="non_resident">Non-resident</option>
          </Select>
          <Select label="Status at the end of the year" value={year.marital_status} onChange={(e) => set({ marital_status: e.target.value as TaxYear["marital_status"] })}>
            <option value="single">Single</option>
            <option value="married">Married</option>
            <option value="divorced">Divorced</option>
            <option value="widowed">Widowed</option>
          </Select>
        </div>
        <p className="text-[13px] text-muted">Residence for tax depends mainly on days spent in Malaysia (usually 182 or more in the year). Check with LHDN if you're unsure.</p>
        <div className="divide-y divide-border">
          <Toggle checked={year.is_disabled} onChange={(v) => set({ is_disabled: v })} label="I'm registered as a disabled person (OKU)" />
          {married && (
            <>
              <Toggle checked={year.spouse_no_income} onChange={(v) => set({ spouse_no_income: v })} label="My spouse has no income, or we chose joint assessment" />
              <Toggle checked={year.spouse_disabled} onChange={(v) => set({ spouse_disabled: v })} label="My spouse is registered as disabled (OKU)" />
            </>
          )}
        </div>
      </fieldset>
    </Card>
  );
}

/* ---------------------------------------------------------------- Estimate */

function Line({ label, value, strong, sub, negative }: { label: string; value: string; strong?: boolean; sub?: boolean; negative?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1.5", sub && "pl-3 text-[13px] text-muted", strong && "font-semibold")}>
      <span className="min-w-0">{label}</span>
      <span className={cn("shrink-0 tabular", negative && "text-positive")}>{negative ? `−${value}` : value}</span>
    </div>
  );
}

function Estimate({ result }: { result: TaxResult }) {
  const balance = toUnits(result.balance);
  const [bandsOpen, setBandsOpen] = useState(false);
  if (!result.supported) {
    return (
      <div className="space-y-2 rounded-xl bg-warning-soft px-3 py-3 text-sm" data-testid="tax-unsupported">
        {result.warnings.map((w) => (
          <p key={w} className="flex gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
            {w}
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-4" data-testid="tax-estimate">
      <div className={cn("rounded-2xl px-4 py-4", balance > 0n ? "bg-brand-soft" : "bg-positive-soft")}>
        <p className="text-[13px] font-medium text-muted">{balance > 0n ? "Estimated balance to pay" : balance < 0n ? "Estimated refund" : "Estimated balance"}</p>
        <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular" data-testid="tax-balance">
          {money(balance < 0n ? result.balance.slice(1) : result.balance)}
        </p>
        <p className="mt-1 text-[13px] text-muted">Tax payable {money(result.taxPayable)} · paid {money(result.paid.total)}</p>
      </div>

      <div className="text-sm">
        <Line label="Aggregate income" value={money(result.aggregateIncome)} />
        {result.deductions.map((d) => (
          <Line key={d.code} sub label={`${d.label}${d.limitedBy ? " (limited)" : ""}`} value={money(d.allowed)} negative />
        ))}
        <Line label="Total income" value={money(result.totalIncome)} />
        {result.reliefs.map((r) => (
          <Line key={r.code} sub label={`${r.ref ? `${r.ref} ` : ""}${r.label}${r.limitedBy ? " (limited)" : ""}`} value={money(r.allowed)} negative />
        ))}
        <Line label="Chargeable income" value={money(result.chargeableIncome)} strong />
        <button type="button" className="w-full text-left" aria-expanded={bandsOpen} onClick={() => setBandsOpen(!bandsOpen)}>
          <Line label={`Tax on chargeable income ${bandsOpen ? "▾" : "▸"}`} value={money(result.taxCharged)} />
        </button>
        {bandsOpen && (
          <table className="mb-2 w-full text-[13px] text-muted">
            <caption className="sr-only">Tax by band</caption>
            <thead>
              <tr>
                <th className="py-1 text-left font-medium">Band</th>
                <th className="py-1 text-right font-medium">Rate</th>
                <th className="py-1 text-right font-medium">Tax</th>
              </tr>
            </thead>
            <tbody>
              {result.bands.map((b) => (
                <tr key={b.from}>
                  <td className="py-0.5">{b.to === null ? `Above ${money(b.from)}` : `${money(b.from)} – ${money(b.to)}`}</td>
                  <td className="py-0.5 text-right tabular">{b.rate}%</td>
                  <td className="py-0.5 text-right tabular">{money(b.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {result.rebates.map((r) => (
          <Line key={r.label} sub label={r.label} value={money(r.amount)} negative />
        ))}
        <Line label="Tax payable" value={money(result.taxPayable)} strong />
        {toUnits(result.paid.pcb) > 0n && <Line sub label="PCB / MTD" value={money(result.paid.pcb)} negative />}
        {toUnits(result.paid.instalment) > 0n && <Line sub label="Instalments" value={money(result.paid.instalment)} negative />}
        {toUnits(result.paid.other) > 0n && <Line sub label="Other tax paid" value={money(result.paid.other)} negative />}
      </div>

      {result.warnings.length > 0 && (
        <ul className="space-y-1.5 rounded-xl bg-warning-soft px-3 py-2.5 text-[13px] text-fg" aria-label="Warnings">
          {result.warnings.map((w) => (
            <li key={w} className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
              {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Sources({ rs }: { rs: RuleSet }) {
  return (
    <div className="space-y-2 border-t border-border pt-4 text-[13px] text-muted">
      <p className="flex items-center gap-1.5 font-medium text-fg">
        <ShieldCheck className="size-4 text-positive" />
        YA {rs.yearOfAssessment} rules, checked against LHDN on {formatDate(rs.verifiedOn!)}
      </p>
      <ul className="space-y-1">
        {rs.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-1 text-brand-ink hover:underline">
              {s.title}
              <ExternalLink className="mt-0.5 size-3 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
      {rs.rules?.notes.map((n) => <p key={n}>{n}</p>)}
    </div>
  );
}

function EstimateCard({ year, ruleSet, result, locked }: { year: TaxYear; ruleSet: RuleSet | null; result: TaxResult | null; locked: boolean }) {
  const update = useUpdateTaxYear();
  const [confirmFile, setConfirmFile] = useState(false);
  return (
    <Card className="order-first lg:order-none lg:sticky lg:top-6">
      <CardHeader
        title="Estimate"
        description={`YA ${year.year_of_assessment} · income earned in ${year.year_of_assessment}`}
        action={locked ? <Badge tone="positive">Filed</Badge> : undefined}
      />
      <div className="space-y-4 p-5">
        {!ruleSet || !result ? (
          <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm" role="status">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="size-4 text-warning" /> Rules for YA {year.year_of_assessment} aren't verified in RULL yet
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              RULL only calculates with tax rates and relief limits that have been checked against official LHDN documents. Nothing is guessed. Your income and tax paid are saved, and the estimate appears once the rules are added.
            </p>
          </div>
        ) : (
          <Estimate result={result} />
        )}
        {ruleSet && <Sources rs={ruleSet} />}
        <p className="text-xs leading-relaxed text-muted">
          An estimate from the figures you entered, not an official assessment. File your return on MyTax (e-Filing); LHDN's assessment is final.
        </p>
        {ruleSet && result && (
          locked ? (
            <Button
              variant="secondary"
              fullWidth
              loading={update.isPending}
              onClick={() => update.mutateAsync({ id: year.id, patch: { status: "draft", filed_on: null, rule_set_id: null } }).then(() => toast.success("Reopened for changes"), (e) => toast.error(friendlyError(e)))}
            >
              Reopen to make changes
            </Button>
          ) : (
            <Button variant="secondary" fullWidth leftIcon={<FileCheck2 className="size-4" />} onClick={() => setConfirmFile(true)}>
              Mark as filed
            </Button>
          )
        )}
      </div>
      <ConfirmDialog
        open={confirmFile}
        title={`Mark YA ${year.year_of_assessment} as filed?`}
        description="The year becomes read-only and keeps using today's version of the rules, so later corrections never change what you filed. You can reopen it."
        confirmLabel="Mark as filed"
        loading={update.isPending}
        onClose={() => setConfirmFile(false)}
        onConfirm={async () => {
          try {
            await update.mutateAsync({ id: year.id, patch: { status: "filed", filed_on: today(), rule_set_id: ruleSet!.id } });
            setConfirmFile(false);
            toast.success("Marked as filed");
          } catch (e) {
            toast.error(friendlyError(e, "Couldn't update."));
          }
        }}
      />
    </Card>
  );
}

/* -------------------------------------------------------------------- Page */

function NewYearDialog({ open, onClose, existing, onCreated }: { open: boolean; onClose: () => void; existing: number[]; onCreated: (ya: number) => void }) {
  const create = useCreateTaxYear();
  const thisYear = new Date().getFullYear();
  const options = [thisYear, thisYear - 1, thisYear - 2, thisYear - 3].filter((y) => !existing.includes(y));
  const [ya, setYa] = useState<number>(options[0] ?? thisYear);
  return (
    <Dialog open={open} onClose={onClose} title="Add a Year of Assessment" description="The Year of Assessment (YA) is the year your income was earned. You file for it in the following year.">
      {options.length === 0 ? (
        <p className="text-sm text-muted">You already have the recent years.</p>
      ) : (
        <div className="space-y-4">
          <Select label="Year of Assessment" value={String(ya)} onChange={(e) => setYa(Number(e.target.value))}>
            {options.map((y) => (
              <option key={y} value={y}>
                YA {y} (income earned in {y}, filed in {y + 1})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button
              loading={create.isPending}
              onClick={async () => {
                try {
                  await create.mutateAsync({ year_of_assessment: ya });
                  onCreated(ya);
                  onClose();
                } catch (e) {
                  toast.error(friendlyError(e, "Couldn't add the year."));
                }
              }}
            >
              Add YA {ya}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Tax records are the user's own (not a workspace's), so training mode never shows them. */
export function TaxPage() {
  const { memberships, active, setActiveWorkspace } = useWorkspace();
  if (!active.workspace.is_training) return <TaxPageContent />;
  const home = memberships.find((m) => !m.workspace.is_training && m.workspace.kind === "personal");
  return (
    <>
      <PageHeader title="Tax" />
      <EmptyState
        icon={Lock}
        title="Tax isn't part of training mode"
        description="Tax records belong to you, not to a workspace, so they stay hidden while you're using sample data."
        action={
          home && (
            <Button variant="secondary" onClick={() => setActiveWorkspace(home.workspace.id)}>
              Exit training
            </Button>
          )
        }
      />
    </>
  );
}

function TaxPageContent() {
  const years = useTaxYears();
  const ruleSets = useRuleSets();
  const del = useDeleteTaxYear();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const list = years.data ?? [];
  const yaParam = Number(params.get("ya"));
  const year = list.find((y) => y.year_of_assessment === yaParam) ?? list[0];
  const detail = useTaxYearDetail(year?.id);
  const ruleSet = year ? pickRuleSet(ruleSets.data, year) : null;
  const locked = year?.status === "filed";

  const result = useMemo(() => {
    if (!year || !ruleSet?.rules || !detail.data) return null;
    return calculateTax(
      ruleSet.rules,
      profileOf(year),
      detail.data.incomes.map((i) => ({ kind: i.kind, amount: i.amount })),
      detail.data.claims.map((c) => ({ code: c.relief_code, amount: c.amount, units: c.units, confirmed: c.confirmed })),
      detail.data.payments.map((p) => ({ kind: p.kind, amount: p.amount })),
    );
  }, [year, ruleSet, detail.data]);

  const header = (
    <PageHeader
      title="Tax"
      description="Malaysian income tax, estimated for you alone. Not an official LHDN filing."
      actions={
        list.length > 0 && (
          <>
            <Select size="sm" aria-label="Year of Assessment" value={String(year?.year_of_assessment ?? "")} onChange={(e) => setParams({ ya: e.target.value }, { replace: true })}>
              {list.map((y) => (
                <option key={y.id} value={y.year_of_assessment}>
                  YA {y.year_of_assessment}
                  {y.status === "filed" ? " · filed" : ""}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="secondary" leftIcon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              Year
            </Button>
          </>
        )
      }
    />
  );

  let body;
  if (years.isError || ruleSets.isError) {
    body = <ErrorState message={friendlyError(years.error ?? ruleSets.error)} onRetry={() => { years.refetch(); ruleSets.refetch(); }} />;
  } else if (years.isPending || ruleSets.isPending) {
    body = <Skeleton className="h-64 w-full rounded-card" />;
  } else if (!year) {
    body = (
      <Card>
        <EmptyState
          icon={Scale}
          title="Start your first Year of Assessment"
          description="Record income, the reliefs you qualify for, and tax already paid (PCB, zakat). RULL estimates the balance using rules checked against LHDN. Your tax records are private to you, even in shared workspaces."
          action={<Button leftIcon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add a year</Button>}
        />
      </Card>
    );
  } else {
    body = (
      <>
        {locked && (
          <p className="mb-4 flex items-center gap-2 rounded-xl bg-surface px-4 py-3 text-sm text-muted">
            <Lock className="size-4" /> YA {year.year_of_assessment} is marked as filed on {formatDate(year.filed_on!)} and is read-only.
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start [&>*]:min-w-0">
          <div className="space-y-4">
            <ProfileSection year={year} locked={locked} />
            {detail.isError ? (
              <ErrorState message={friendlyError(detail.error)} onRetry={() => detail.refetch()} />
            ) : !detail.data ? (
              <Skeleton className="h-48 w-full rounded-card" />
            ) : (
              <>
                <IncomeSection year={year} incomes={detail.data.incomes} locked={locked} />
                <ReliefSection year={year} rules={ruleSet?.rules ?? null} profile={profileOf(year)} claims={detail.data.claims} locked={locked} />
                <PaymentSection year={year} payments={detail.data.payments} locked={locked} />
              </>
            )}
            {!locked && (
              <Button variant="ghost" className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
                Delete YA {year.year_of_assessment}
              </Button>
            )}
          </div>
          <EstimateCard year={year} ruleSet={ruleSet} result={result} locked={locked} />
        </div>
        <ConfirmDialog
          open={confirmDelete}
          title={`Delete YA ${year.year_of_assessment}?`}
          description="Its income, claims and payments are deleted. Receipts linked as evidence stay in Receipts."
          confirmLabel="Delete"
          destructive
          loading={del.isPending}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await del.mutateAsync(year.id);
              setConfirmDelete(false);
              setParams({}, { replace: true });
              toast.success("Deleted");
            } catch (e) {
              toast.error(friendlyError(e, "Couldn't delete."));
            }
          }}
        />
      </>
    );
  }

  return (
    <>
      {header}
      {body}
      <NewYearDialog
        open={adding}
        onClose={() => setAdding(false)}
        existing={list.map((y) => y.year_of_assessment)}
        onCreated={(ya) => setParams({ ya: String(ya) }, { replace: true })}
      />
    </>
  );
}
