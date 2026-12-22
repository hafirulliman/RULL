import { Briefcase, Check, ChevronsUpDown, GraduationCap, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { workspaceSubtitle, type Membership, type WorkspaceKind } from "./api";
import { useWorkspace } from "./WorkspaceProvider";

export function WorkspaceIcon({ kind, training, className }: { kind: WorkspaceKind; training?: boolean; className?: string }) {
  const Icon = training ? GraduationCap : kind === "business" ? Briefcase : User;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl",
        training ? "bg-warning-soft text-warning" : kind === "business" ? "bg-fg text-bg" : "bg-brand-soft text-brand",
        className ?? "size-9",
      )}
    >
      <Icon className="size-[18px]" strokeWidth={2} />
    </span>
  );
}

function WorkspaceOptions({ onPicked }: { onPicked: () => void }) {
  const { memberships, active, setActiveWorkspace } = useWorkspace();
  return (
    <ul className="space-y-1" role="listbox" aria-label="Workspaces">
      {memberships.map((m: Membership) => {
        const selected = m.workspace.id === active.workspace.id;
        return (
          <li key={m.workspace.id} role="none">
            <button
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => {
                setActiveWorkspace(m.workspace.id);
                onPicked();
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors",
                selected ? "bg-brand-soft/60" : "hover:bg-surface",
              )}
            >
              <WorkspaceIcon kind={m.workspace.kind} training={m.workspace.is_training} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{m.workspace.name}</span>
                <span className="block text-xs text-muted">{workspaceSubtitle(m.workspace)}</span>
              </span>
              {selected && <Check className="size-[18px] text-brand" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Sidebar variant: dropdown under the button (desktop). */
export function WorkspaceSwitcherMenu() {
  const { memberships, active } = useWorkspace();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const canSwitch = memberships.length > 1;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => canSwitch && setOpen((o) => !o)}
        aria-haspopup={canSwitch ? "listbox" : undefined}
        aria-expanded={canSwitch ? open : undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-2.5 py-2.5 text-left shadow-card",
          canSwitch ? "hover:bg-surface" : "cursor-default",
        )}
      >
        <WorkspaceIcon kind={active.workspace.kind} training={active.workspace.is_training} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{active.workspace.name}</span>
          <span className="block text-xs text-muted">{workspaceSubtitle(active.workspace)}</span>
        </span>
        {canSwitch && <ChevronsUpDown className="size-4 text-subtle" />}
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 animate-rise rounded-2xl border border-border bg-elevated p-1.5 shadow-pop">
          <WorkspaceOptions onPicked={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/** Top-bar variant: compact button that opens a bottom sheet (mobile). */
export function WorkspaceSwitcherSheet() {
  const { memberships, active } = useWorkspace();
  const [open, setOpen] = useState(false);
  const canSwitch = memberships.length > 1;
  return (
    <>
      <button
        type="button"
        onClick={() => canSwitch && setOpen(true)}
        className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl pr-2 text-left"
        aria-label={canSwitch ? `Workspace: ${active.workspace.name}. Switch workspace` : undefined}
      >
        <WorkspaceIcon kind={active.workspace.kind} training={active.workspace.is_training} className="size-8" />
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-[15px] font-semibold leading-tight">
            <span className="truncate">{active.workspace.name}</span>
            {canSwitch && <ChevronsUpDown className="size-3.5 shrink-0 text-subtle" />}
          </span>
          <span className="block text-xs leading-tight text-muted">{workspaceSubtitle(active.workspace)}</span>
        </span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Switch workspace">
        <WorkspaceOptions onPicked={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
