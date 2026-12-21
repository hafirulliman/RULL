/**
 * Turn API/database errors into short, human messages. Raw error details are
 * not shown to the user and never include financial values.
 */
export function friendlyError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  const e = error as { message?: string; code?: string; status?: number };
  const msg = e.message ?? "";

  if (/invalid login credentials/i.test(msg)) return "Incorrect email or password.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email address first.";
  if (/rate limit|too many requests/i.test(msg) || e.status === 429)
    return "Too many attempts. Please wait a moment and try again.";
  if (/failed to fetch|network/i.test(msg)) return "Can't reach the server. Check your connection.";
  if (/weak password|password should/i.test(msg)) return msg;
  if (e.code === "42501") return "You don't have permission to do that.";
  if (e.code === "23514") return msg || "That change isn't allowed.";
  if (e.code === "23505") return "That already exists.";
  return fallback;
}
