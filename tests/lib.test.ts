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
  it("never leaks unknown raw messages", () =>
    expect(friendlyError({ message: "relation secret_table does not exist" })).toBe("Something went wrong. Please try again."));
});

describe("newPasswordSchema", () => {
  it("accepts a strong password", () => expect(newPasswordSchema.safeParse("RullStrong2026").success).toBe(true));
  it.each(["short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll"])("rejects %s", (p) =>
    expect(newPasswordSchema.safeParse(p).success).toBe(false),
  );
});
