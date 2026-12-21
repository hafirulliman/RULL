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
  // Our own validation triggers raise readable messages; raw CHECK failures don't.
  if (e.code === "23514") return !msg || /violates check constraint/i.test(msg) ? "That value isn't allowed." : msg;
  if (e.code === "23505") return "That already exists.";
  return fallback;
}

/** Errors from finance writes, with domain wording. */
export function financeError(error: unknown, fallback = "Couldn't save. Please try again."): string {
  const e = error as { code?: string; message?: string };
  if (e?.code === "23503" && /violates foreign key/i.test(e.message ?? ""))
    return "This is still used by transactions or schedules. Archive it instead.";
  if (e?.code === "23505") return "Something with that name already exists.";
  if (e?.code === "P0002") return "That item no longer exists. Refresh and try again.";
  if (e?.code === "22003") return "That amount is too large.";
  return friendlyError(error, fallback);
}
