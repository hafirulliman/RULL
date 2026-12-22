import { GraduationCap, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { friendlyError } from "@/lib/errors";
import { endTraining, useEndTraining, useStartTraining, type WorkspaceKind } from "@/features/workspaces/api";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

const sampleLabel: Record<WorkspaceKind, string> = { personal: "personal", business: "business" };

/**
 * Settings card: start, reset or end training mode. Training is a separate,
 * private workspace of fake RM data for showing someone how RULL works.
 */
export function TrainingSection() {
  const { memberships, active, setActiveWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const start = useStartTraining();
  const end = useEndTraining();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [resetting, setResetting] = useState(false);
  const training = memberships.find((m) => m.workspace.is_training);
  const realHome = memberships.find((m) => !m.workspace.is_training && m.workspace.kind === "personal") ?? memberships.find((m) => !m.workspace.is_training);

  async function begin(kind: WorkspaceKind) {
    try {
      const ws = await start.mutateAsync(kind);
      setActiveWorkspace(ws.id);
      navigate("/");
      toast.success("Training mode is on. Everything here is sample data.");
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't start training mode."));
    }
  }

  async function reset() {
    if (!training) return;
    setResetting(true);
    try {
      await endTraining(training.workspace.id);
      const ws = await start.mutateAsync(training.workspace.kind);
      setActiveWorkspace(ws.id);
      navigate("/");
      toast.success("Sample data reset.");
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't reset the sample data."));
    } finally {
      setResetting(false);
    }
  }

  async function finish() {
    if (!training) return;
    try {
      if (realHome) setActiveWorkspace(realHome.workspace.id);
      await end.mutateAsync(training.workspace.id);
      setConfirmEnd(false);
      toast.success("Training mode ended. Sample data deleted.");
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't end training mode."));
    }
  }

  return (
    <Card className="animate-rise">
      <CardHeader
        title="Training mode"
        description="Practise or show someone how RULL works using fake sample data. It's a separate workspace: your real records are never changed or shown in it."
      />
      <div className="space-y-3 p-5">
        {training ? (
          <>
            <div className="flex items-center gap-3 rounded-2xl bg-warning-soft px-3.5 py-3 text-warning">
              <GraduationCap className="size-5 shrink-0" />
              <p className="text-sm font-medium">
                On · sample {sampleLabel[training.workspace.kind]} data
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {active.workspace.id !== training.workspace.id && (
                <Button
                  size="sm"
                  onClick={() => {
                    setActiveWorkspace(training.workspace.id);
                    navigate("/");
                  }}
                >
                  Open training
                </Button>
              )}
              <Button size="sm" variant="secondary" leftIcon={<RotateCcw className="size-4" />} loading={resetting} onClick={reset}>
                Reset sample data
              </Button>
              <Button size="sm" variant="secondary" className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmEnd(true)}>
                End training
              </Button>
            </div>
          </>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" loading={start.isPending && start.variables === "personal"} disabled={start.isPending} onClick={() => begin("personal")}>
              Start with personal sample
            </Button>
            <Button variant="secondary" loading={start.isPending && start.variables === "business"} disabled={start.isPending} onClick={() => begin("business")}>
              Start with business sample
            </Button>
          </div>
        )}
        <p className="text-[13px] text-muted">
          Sample data covers the last 3 months: accounts, transactions, transfers, budgets and recurring bills. Feel free to add, edit or delete anything. Tax isn't
          included, because tax records are your own and not part of a workspace.
        </p>
      </div>
      <ConfirmDialog
        open={confirmEnd}
        title="End training mode?"
        description="The training workspace and all its sample data will be deleted. Your real workspaces aren't affected."
        confirmLabel="End training"
        destructive
        loading={end.isPending}
        onClose={() => setConfirmEnd(false)}
        onConfirm={finish}
      />
    </Card>
  );
}
