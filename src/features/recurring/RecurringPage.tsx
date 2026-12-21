import { ArrowLeft, CalendarClock, Plus, Repeat } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { daysUntil, formatDate } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import { useLookups } from "@/features/finance/lookups";
import { CategoryIcon } from "@/features/categories/icons";
import { describeSchedule, useRecurring, useRecurringAction, type Recurring } from "./api";
import { RecurringForm } from "./RecurringForm";

export function DueBadge({ r }: { r: Recurring }) {
  if (r.paused) return <Badge>Paused</Badge>;
  if (!r.next_due_date) return <Badge>Ended</Badge>;
  const d = daysUntil(r.next_due_date);
  if (d < 0) return <Badge tone="negative">Overdue {-d}d</Badge>;
  if (d === 0) return <Badge tone="warning">Due today</Badge>;
  if (d <= 7) return <Badge tone="brand">In {d}d</Badge>;
  return null;
}

export function RecurringItem({ r, onEdit, compact }: { r: Recurring; onEdit?: () => void; compact?: boolean }) {
  const { accountMap, categoryMap } = useLookups();
  const { canEdit } = useWs();
  const action = useRecurringAction();
  const cat = r.category_id ? categoryMap.get(r.category_id) : undefined;
  const acc = accountMap.get(r.account_id);
  const due = !r.paused && r.next_due_date && daysUntil(r.next_due_date) <= 0;
  const currency = acc?.currency ?? "MYR";

  async function run(kind: "post" | "skip") {
    try {
      const n = await action.mutateAsync({ kind, id: r.id });
      toast.success(kind === "post" ? `Recorded ${n} ${n === 1 ? "payment" : "payments"}` : "Skipped to the next date");
    } catch (err) {
      toast.error(financeError(err));
    }
  }

  return (
    <div className={cn("flex items-center gap-3 rounded-2xl px-2", compact ? "py-2" : "py-3", r.paused && "opacity-60")}>
      <button type="button" onClick={onEdit} disabled={!onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <CategoryIcon icon={cat?.icon} color={cat?.color} transfer={r.type === "transfer"} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium">{r.description}</span>
            <DueBadge r={r} />
          </span>
          <span className="block truncate text-[13px] text-muted">
            {describeSchedule(r)}
            {r.next_due_date ? ` · next ${formatDate(r.next_due_date)}` : ""}
          </span>
        </span>
        <span className={cn("shrink-0 text-[15px] font-semibold tabular", r.type === "income" && "text-positive")}>
          {formatMoney(r.type === "expense" ? -r.amount : r.amount, currency, { sign: r.type === "income" ? "always" : "auto" })}
        </span>
      </button>
      {due && canEdit && (
        <div className="flex shrink-0 gap-1">
          <Button size="sm" loading={action.isPending} onClick={() => run("post")}>
            Record
          </Button>
          {!compact && (
            <Button size="sm" variant="ghost" disabled={action.isPending} onClick={() => run("skip")}>
              Skip
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function RecurringPage() {
  const { workspace, canEdit } = useWs();
  const recurring = useRecurring();
  const [editing, setEditing] = useState<Recurring | "new" | null>(null);
  const list = recurring.data ?? [];
  const dueCount = list.filter((r) => !r.paused && r.next_due_date && daysUntil(r.next_due_date) <= 0).length;

  return (
    <>
      <Link to="/transactions" className="-mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Transactions
      </Link>
      <PageHeader
        title="Recurring"
        description={dueCount ? `${dueCount} due now · ${workspace.name}` : workspace.name}
        actions={
          canEdit && (
            <Button size="sm" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              Add
            </Button>
          )
        }
      />
      <p className="-mt-3 mb-4 flex items-start gap-2 text-sm text-muted">
        <CalendarClock className="mt-0.5 size-4 shrink-0" />
        When a payment is due, tap Record to add it to your transactions, or Skip if it didn't happen. Each date can only be recorded once.
      </p>
      {recurring.isError ? (
        <ErrorState message={friendlyError(recurring.error)} onRetry={() => recurring.refetch()} />
      ) : recurring.isPending ? (
        <Skeleton className="h-48 w-full rounded-card" />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={Repeat}
            title="No recurring transactions"
            description="Add salary, rent, bills, instalments and subscriptions so you can see what's coming up."
            action={
              canEdit && (
                <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
                  Add recurring
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <Card className="divide-y divide-border p-1.5">
          {list.map((r) => (
            <RecurringItem key={r.id} r={r} onEdit={canEdit ? () => setEditing(r) : undefined} />
          ))}
        </Card>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New recurring transaction" : "Edit recurring"} className="sm:max-w-lg">
        {editing !== null && <RecurringForm key={editing === "new" ? "new" : editing.id} existing={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}
