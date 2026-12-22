import { describe, expect, it } from "vitest";
import { initials } from "@/components/layout/UserMenu";
import { friendlyError } from "@/lib/errors";
import { newPasswordSchema } from "@/features/auth/validation";

describe("initials", () => {
  it("uses first and last name", () => expect(initials("Nur Aisyah Binti Ali")).toBe("NA"));
  it("handles single names", () => expect(initials("hafirul")).toBe("H"));
  it("handles empty", () => expect(initials("")).toBe("·"));
});

describe("friendlyError", () => {
  it("maps bad credentials", () =>
    expect(friendlyError({ message: "Invalid login credentials" })).toBe("Incorrect email or password."));
  it("maps permission errors", () =>
    expect(friendlyError({ code: "42501", message: "permission denied for table x" })).toMatch(/permission/));
  it("explains hosting setup mistakes", () => {
    expect(friendlyError({ message: "Invalid API key", status: 401 })).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY/);
    expect(friendlyError({ message: "Forbidden use of secret API key in browser" })).toMatch(/publishable key/);
    expect(friendlyError({ message: "Email logins are disabled", code: "email_provider_disabled" })).toMatch(/Email provider/);
    expect(friendlyError({ message: "Invalid path specified in request URL" })).toMatch(/VITE_SUPABASE_URL/);
  });
  it("says when the database is missing a migration", () =>
    expect(friendlyError({ code: "PGRST202", message: "Could not find the function public.start_training(_kind) in the schema cache" })).toMatch(/SQL Editor/));
  it("never leaks unknown raw messages", () =>
    expect(friendlyError({ message: "relation secret_table does not exist" })).toBe("Something went wrong. Please try again."));
});

describe("newPasswordSchema", () => {
  it("accepts a strong password", () => expect(newPasswordSchema.safeParse("RullStrong2026").success).toBe(true));
  it.each(["short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll"])("rejects %s", (p) =>
    expect(newPasswordSchema.safeParse(p).success).toBe(false),
  );
});
