/**
 * Public runtime configuration. Only VITE_* variables are exposed to the
 * browser. These two values are safe to ship: data is protected by RLS.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

function looksLikeServiceKey(k: string): boolean {
  if (k.startsWith("sb_secret_")) return true;
  // Legacy JWT keys: refuse a service_role JWT outright.
  const payload = k.split(".")[1];
  if (!payload) return false;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return json?.role === "service_role";
  } catch {
    return false;
  }
}

export type EnvStatus =
  | { ok: true; supabaseUrl: string; supabaseKey: string }
  | { ok: false; problem: string };

export const env: EnvStatus = (() => {
  if (!url || !key) {
    return {
      ok: false,
      problem:
        "VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set. Copy .env.example to .env.local and fill in your Supabase project values.",
    };
  }
  if (looksLikeServiceKey(key)) {
    return {
      ok: false,
      problem:
        "The configured Supabase key is a secret/service-role key. Never ship it to the browser — use the publishable (anon) key instead, and rotate the secret key in Supabase.",
    };
  }
  try {
    if (!new URL(url).host) throw new Error("no host");
  } catch {
    return { ok: false, problem: "VITE_SUPABASE_URL is not a valid URL." };
  }
  return { ok: true, supabaseUrl: url, supabaseKey: key };
})();
