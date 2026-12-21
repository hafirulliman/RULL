import { MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { friendlyError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { AuthLayout } from "./AuthLayout";
import { emailSchema } from "./validation";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const { error: err } = await getSupabase().auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${window.location.origin}/update-password`,
    });
    setSubmitting(false);
    // Always show the same message so the form can't be used to discover accounts.
    if (err && (err as { status?: number }).status === 429) {
      setError(friendlyError(err));
      return;
    }
    setSent(true);
  }

  return (
    <AuthLayout title="Reset password" subtitle="We'll email you a secure link to set a new password.">
      {sent ? (
        <div className="space-y-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
            <MailCheck className="size-6" />
          </div>
          <p className="text-sm text-muted">
            If an account exists for <span className="font-medium text-fg">{email.trim()}</span>, a reset link is on its way.
          </p>
          <Link to="/login" className="text-sm font-medium text-brand-ink hover:underline">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error}
          />
          <Button type="submit" size="lg" fullWidth loading={submitting}>
            Send reset link
          </Button>
          <div className="text-center">
            <Link to="/login" className="text-sm font-medium text-muted hover:text-fg">
              Back to sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
