import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { friendlyError } from "@/lib/errors";
import { AuthLayout } from "./AuthLayout";
import { useAuth } from "./AuthProvider";
import { PasswordField } from "./PasswordField";
import { firstError, loginSchema } from "./validation";

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Only return to an in-app path (never "//host" or a full URL).
  const requested = (location.state as { from?: string } | null)?.from;
  const from = requested && /^\/(?![/\\])/.test(requested) ? requested : "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={from} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    setErrors(firstError(parsed));
    if (!parsed.success) return;

    setSubmitting(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
      navigate(from, { replace: true });
    } catch (err) {
      // Unrecognised auth errors carry the server's reason, so setup problems
      // can be diagnosed from the phone. (Auth messages hold no financial data.)
      const reason = (err as { message?: string } | null)?.message?.slice(0, 160);
      setFormError(friendlyError(err, reason ? `Couldn't sign in: ${reason}` : "Couldn't sign in. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your RULL account">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        {formError && (
          <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" fullWidth loading={submitting}>
          Sign in
        </Button>
        <div className="pt-1 text-center">
          <Link to="/forgot-password" className="text-sm font-medium text-brand-ink hover:underline">
            Forgot password?
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
