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
  if (/timed out|timeouterror/i.test(msg) || (error as { name?: string }).name === "TimeoutError")
    return "The connection is slow. Please try again.";
  // Setup mistakes on the hosting side: say exactly what to fix.
  if (/invalid api key|no api key/i.test(msg))
    return "RULL's Supabase key is wrong. In Vercel, set VITE_SUPABASE_PUBLISHABLE_KEY to the project's publishable key, then redeploy.";
  if (/secret api key/i.test(msg))
    return "A secret Supabase key was used. Put the publishable key in Vercel instead, redeploy, and rotate the secret key.";
  if (/email logins are disabled|provider is not enabled|email_provider_disabled/i.test(msg) || e.code === "email_provider_disabled")
    return "Email sign-in is turned off. In Supabase → Authentication → Sign In / Providers, turn the Email provider on.";
  if (/invalid path specified/i.test(msg))
    return "RULL's Supabase URL is wrong. In Vercel, VITE_SUPABASE_URL must be just https://<project>.supabase.co, then redeploy.";
  // The app is newer than the database: a migration hasn't been run yet.
  if (["PGRST202", "PGRST204", "42883", "42703"].includes(e.code ?? "") || /could not find the function/i.test(msg))
    return "RULL's database needs an update. Run the newest file in supabase/migrations in the Supabase SQL Editor, then try again.";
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
