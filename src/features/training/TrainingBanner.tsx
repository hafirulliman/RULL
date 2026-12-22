import { GraduationCap } from "lucide-react";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

/** Always visible while the training workspace is open, so sample data is never mistaken for real. */
export function TrainingBanner() {
  const { memberships, active, setActiveWorkspace } = useWorkspace();
  if (!active.workspace.is_training) return null;
  const home =
    memberships.find((m) => !m.workspace.is_training && m.workspace.kind === "personal") ?? memberships.find((m) => !m.workspace.is_training);
  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-3.5 py-2.5 text-warning">
      <GraduationCap className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">Training mode.</span> All amounts here are fake sample data.
      </p>
      {home && (
        <button
          type="button"
          onClick={() => setActiveWorkspace(home.workspace.id)}
          className="min-h-11 shrink-0 rounded-xl px-2.5 text-sm font-semibold underline underline-offset-2 hover:no-underline"
        >
          Exit
        </button>
      )}
    </div>
  );
}
