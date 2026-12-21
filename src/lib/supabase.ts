import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { env } from "./env";

export type Supabase = SupabaseClient<Database>;

/**
 * Single shared Supabase client. `null` when the app is not configured, in
 * which case the UI shows a setup screen instead of crashing.
 */
export const supabase: Supabase | null = env.ok
  ? createClient<Database>(env.supabaseUrl, env.supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
        storageKey: "luma.auth",
      },
    })
  : null;

/** Use inside components/hooks that only render when configured. */
export function getSupabase(): Supabase {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
