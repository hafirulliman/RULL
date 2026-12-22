import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { qk } from "@/lib/queryClient";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/features/auth/AuthProvider";

export type Workspace = Tables<"workspaces">;
export type WorkspaceRole = Enums<"workspace_role">;
export type WorkspaceKind = Enums<"workspace_kind">;
export interface Membership {
  role: WorkspaceRole;
  workspace: Workspace;
}

const kindOrder: Record<WorkspaceKind, number> = { personal: 0, business: 1 };

/** Workspaces the signed-in user belongs to (RLS also enforces this). */
export function useMemberships() {
  const user = useUser();
  return useQuery({
    queryKey: qk.memberships(user.id),
    queryFn: async (): Promise<Membership[]> => {
      const { data, error } = await getSupabase()
        .from("workspace_members")
        .select("role, workspace:workspaces(*)")
        .eq("user_id", user.id);
      if (error) throw error;
      return (data ?? [])
        .filter((m): m is Membership => m.workspace !== null)
        .sort(
          (a, b) =>
            // Training (sample data) always sits last.
            Number(a.workspace.is_training) - Number(b.workspace.is_training) ||
            kindOrder[a.workspace.kind] - kindOrder[b.workspace.kind] ||
            a.workspace.created_at.localeCompare(b.workspace.created_at),
        );
    },
  });
}

export function useCreateBusinessWorkspace() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string }) => {
      const { data, error } = await getSupabase().rpc("create_workspace", {
        _name: input.name,
        _kind: "business",
      });
      if (error) throw error;
      return data as Workspace;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.memberships(user.id) }),
  });
}

/** Label under a workspace name: "Personal", "Business" or "Training · sample data". */
export function workspaceSubtitle(ws: Pick<Workspace, "kind" | "is_training">): string {
  return ws.is_training ? "Training · sample data" : kindLabel[ws.kind];
}

/** Real (non-training) memberships: for anything that spans workspaces. */
export const realMemberships = (list: Membership[]) => list.filter((m) => !m.workspace.is_training);

/**
 * Training mode: creates the caller's private sample workspace, filled with
 * fake RM data (server side, in start_training).
 */
export function useStartTraining() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (kind: WorkspaceKind) => {
      const { data, error } = await getSupabase().rpc("start_training", { _kind: kind });
      if (error) throw error;
      return data as Workspace;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.memberships(user.id) }),
  });
}

/**
 * Ends training: removes any receipts added while training (files first, as
 * SQL can't delete Storage objects), then deletes the sample workspace and
 * all of its data. Real workspaces are never touched.
 */
export async function endTraining(trainingWorkspaceId: string): Promise<void> {
  const sb = getSupabase();
  const { data: docs, error: dErr } = await sb.from("documents").select("id").eq("workspace_id", trainingWorkspaceId);
  if (dErr) throw dErr;
  if (docs.length) {
    const ids = docs.map((d) => d.id);
    const { data: files, error: fErr } = await sb.from("document_files").select("storage_path, thumb_path").in("document_id", ids);
    if (fErr) throw fErr;
    const { error } = await sb.from("documents").delete().in("id", ids);
    if (error) throw error;
    const paths = (files ?? []).flatMap((f) => [f.storage_path, f.thumb_path]).filter((p): p is string => !!p);
    // Best effort, like deleting a receipt: unreferenced files are unreachable.
    if (paths.length) await sb.storage.from("receipts").remove(paths);
  }
  const { error } = await sb.rpc("end_training");
  if (error) throw error;
}

export function useEndTraining() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: endTraining,
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: qk.ws(id) });
      return qc.invalidateQueries({ queryKey: qk.memberships(user.id) });
    },
  });
}

export function useRenameWorkspace() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; name: string }) => {
      const { data, error } = await getSupabase()
        .from("workspaces")
        .update({ name: input.name })
        .eq("id", input.id)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.memberships(user.id) }),
  });
}

export const roleLabel: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

export const kindLabel: Record<WorkspaceKind, string> = {
  personal: "Personal Finance",
  business: "Business Finance",
};
