import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { qk } from "@/lib/queryClient";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

/** Active workspace id + a function that refreshes everything in it. */
export function useWs() {
  const { active } = useWorkspace();
  const qc = useQueryClient();
  const wsId = active.workspace.id;
  const invalidate = useCallback(() => qc.invalidateQueries({ queryKey: qk.ws(wsId) }), [qc, wsId]);
  return {
    wsId,
    workspace: active.workspace,
    canEdit: active.role !== "viewer",
    key: (...parts: unknown[]) => [...qk.ws(wsId), ...parts] as const,
    invalidate,
  };
}
