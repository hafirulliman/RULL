import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Tables, TablesUpdate } from "@/lib/database.types";
import { qk } from "@/lib/queryClient";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/features/auth/AuthProvider";

export type Profile = Tables<"profiles">;
export type Preferences = Tables<"user_preferences">;

export function useProfile() {
  const user = useUser();
  return useQuery({
    queryKey: qk.profile(user.id),
    queryFn: async () => {
      const { data, error } = await getSupabase().from("profiles").select("*").eq("id", user.id).single();
      if (error) throw error;
      return data;
    },
  });
}

export function useUpdateProfile() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Pick<TablesUpdate<"profiles">, "display_name">) => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .update(patch)
        .eq("id", user.id)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => qc.setQueryData(qk.profile(user.id), data),
  });
}

export function usePreferences() {
  const user = useUser();
  return useQuery({
    queryKey: qk.preferences(user.id),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("user_preferences")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

type PreferencesPatch = Pick<
  TablesUpdate<"user_preferences">,
  "theme" | "last_workspace_id" | "default_currency" | "locale" | "notifications"
>;

export function useUpdatePreferences() {
  const user = useUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: PreferencesPatch) => {
      // The row is created at signup, so this is normally a plain update.
      // (Not an upsert: that would require UPDATE permission on user_id,
      // which clients deliberately don't have.)
      const supabase = getSupabase();
      const updated = await supabase
        .from("user_preferences")
        .update(patch)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (updated.error) throw updated.error;
      if (updated.data) return updated.data;

      const inserted = await supabase
        .from("user_preferences")
        .insert({ user_id: user.id, ...patch })
        .select("*")
        .single();
      if (inserted.error) throw inserted.error;
      return inserted.data;
    },
    onSuccess: (data) => qc.setQueryData(qk.preferences(user.id), data),
  });
}
