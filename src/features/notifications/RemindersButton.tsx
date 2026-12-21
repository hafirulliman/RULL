import { AlertTriangle, Bell, CalendarClock, Landmark, PiggyBank, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { friendlyError } from "@/lib/errors";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { useDismissReminder, useReminders } from "./api";
import type { Reminder } from "./model";

const kindIcon = { recurring: CalendarClock, budget: PiggyBank, tax: Landmark } as const;
const toneClass = {
  critical: "bg-negative-soft text-negative",
  warning: "bg-warning-soft text-warning",
  info: "bg-brand-soft text-brand-ink",
} as const;

/** Bell with a count; opens the list of reminders. */
export function RemindersButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const { reminders } = useReminders();
  const count = reminders.length;
  const urgent = reminders.some((r) => r.tone === "critical");

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={count ? `Reminders, ${count} new` : "Reminders"}
        className={cn("relative grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg", className)}
      >
        <Bell className="size-[21px]" strokeWidth={1.9} />
        {count > 0 && (
          <span
            aria-hidden
            className={cn(
              "absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-bg",
              urgent ? "bg-negative" : "bg-brand-solid",
            )}
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && <RemindersDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function RemindersDialog({ onClose }: { onClose: () => void }) {
  const { reminders, loading } = useReminders();
  const dismissReminder = useDismissReminder();
  const { setActiveWorkspace, active } = useWorkspace();
  const navigate = useNavigate();

  function go(r: Reminder) {
    if (r.workspaceId && r.workspaceId !== active.workspace.id) setActiveWorkspace(r.workspaceId);
    onClose();
    navigate(r.to);
  }

  async function onDismiss(r: Reminder) {
    try {
      await dismissReminder(r.key);
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't dismiss the reminder."));
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Reminders"
      description="Shown when you open LUMA. Change what appears in Settings → Notifications."
    >
      {loading && reminders.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Checking…</p>
      ) : reminders.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <Bell className="size-8 text-subtle" strokeWidth={1.6} />
          <p className="text-[15px] font-medium">You're all caught up</p>
          <p className="text-sm text-muted">Nothing due soon and no budgets near their limit.</p>
        </div>
      ) : (
        <ul className="-mx-1 space-y-1" aria-label="Reminders">
          {reminders.map((r) => {
            const Icon = r.tone === "critical" ? AlertTriangle : kindIcon[r.kind];
            return (
              <li key={r.key} className="flex items-start gap-1 rounded-2xl hover:bg-surface">
                <button type="button" onClick={() => go(r)} className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-2xl p-2 text-left">
                  <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", toneClass[r.tone])}>
                    <Icon className="size-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium">{r.title}</span>
                    <span className="block text-[13px] text-muted">{r.detail}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(r)}
                  aria-label={`Dismiss: ${r.title}`}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-subtle hover:bg-card hover:text-fg"
                >
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
