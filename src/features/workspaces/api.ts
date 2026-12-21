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
    mutationFn: async (input: { name: string; baseCurrency: string }) => {
      const { data, error } = await getSupabase().rpc("create_workspace", {
        _name: input.name,
        _kind: "business",
        _base_currency: input.baseCurrency,
      });
      if (error) throw error;
      return data as Workspace;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.memberships(user.id) }),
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
