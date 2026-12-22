import { afterEach, describe, expect, it, vi } from "vitest";

async function loadEnv(vars: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v as string);
  return (await import("@/lib/env")).env;
}

const fakeJwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.y`;

describe("env", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reports missing configuration", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" });
    expect(env.ok).toBe(false);
  });
  it("accepts a publishable key", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" });
    expect(env.ok).toBe(true);
  });
  it("refuses a secret key", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" });
    expect(env.ok).toBe(false);
  });
  it("refuses a legacy service_role JWT", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: fakeJwt("service_role") });
    expect(env.ok).toBe(false);
  });
  it("keeps only the origin of a pasted API URL and trims spaces", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: " https://abc.supabase.co/rest/v1/ \n", VITE_SUPABASE_PUBLISHABLE_KEY: " sb_publishable_x\n" });
    expect(env).toEqual({ ok: true, supabaseUrl: "https://abc.supabase.co", supabaseKey: "sb_publishable_x" });
  });
  it("accepts a legacy anon JWT", async () => {
    const env = await loadEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: fakeJwt("anon") });
    expect(env.ok).toBe(true);
  });
});
