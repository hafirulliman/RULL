import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FullScreenLoader } from "@/components/ui/Spinner";
import { friendlyError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { AuthLayout } from "./AuthLayout";
import { useAuth } from "./AuthProvider";
import { PasswordField } from "./PasswordField";
import { newPasswordSchema } from "./validation";

/** Landing page for the password-reset email link. */
export function UpdatePasswordPage() {
  const { user, initialising, clearRecovering } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  if (initialising) return <FullScreenLoader />;
  if (!user) {
    const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, "&"));
    const cameFromLink = params.has("code") || params.has("error") || params.has("error_description");
    if (!cameFromLink) return <Navigate to="/login" replace />;
    return (
      <AuthLayout title="Link couldn't be used" subtitle="Reset links expire, and must be opened in the same browser you requested them from.">
        <div className="space-y-4 text-center text-sm text-muted">
          <p>
            On iPhone, request the reset from <span className="font-medium text-fg">Safari</span> (not the installed app),
            then open the email link — it opens in Safari too.
          </p>
          <Link to="/forgot-password" className="inline-block font-medium text-brand-ink hover:underline">
            Request a new link
          </Link>
        </div>
      </AuthLayout>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = newPasswordSchema.safeParse(password);
    const next: typeof errors = {};
    if (!parsed.success) next.password = parsed.error.issues[0]?.message;
    if (password !== confirm) next.confirm = "Passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    const { error } = await getSupabase().auth.updateUser({ password });
    setSubmitting(false);
    if (error) {
      setErrors({ form: friendlyError(error, "Couldn't update your password.") });
      return;
    }
    clearRecovering();
    toast.success("Password updated");
    navigate("/", { replace: true });
  }

  return (
    <AuthLayout title="Set a new password" subtitle="At least 10 characters with upper- and lowercase letters and a number.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <PasswordField
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        {errors.form && (
          <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
            {errors.form}
          </p>
        )}
        <Button type="submit" size="lg" fullWidth loading={submitting}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  );
}
