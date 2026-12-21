import { ChevronRight, Download, Plus, Repeat, Shapes, Coins, LogOut, Pencil } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { ThemeSegmented } from "@/components/layout/UserMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import { CURRENCIES } from "@/lib/currency";
import { friendlyError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { usePreferences, useProfile, useUpdateProfile } from "@/features/account/api";
import { useAuth, useUser } from "@/features/auth/AuthProvider";
import { PasswordField } from "@/features/auth/PasswordField";
import { newPasswordSchema } from "@/features/auth/validation";
import {
  kindLabel,
  roleLabel,
  useCreateBusinessWorkspace,
  useRenameWorkspace,
  type Membership,
} from "@/features/workspaces/api";
import { useNotificationPrefs, useSaveNotificationPrefs } from "@/features/notifications/api";
import type { NotificationPrefs } from "@/features/notifications/model";
import { WorkspaceIcon } from "@/features/workspaces/WorkspaceSwitcher";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

const nameSchema = z.string().trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer.");

function Section({ title, description, children, action }: { title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="animate-rise">
      <CardHeader title={title} description={description} action={action} />
      <div className="p-5">{children}</div>
    </Card>
  );
}

function ProfileSection() {
  const user = useUser();
  const profile = useProfile();
  const update = useUpdateProfile();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = name ?? profile.data?.display_name ?? "";
  const dirty = name !== null && name.trim() !== profile.data?.display_name;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = nameSchema.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid name.");
    setError(null);
    try {
      await update.mutateAsync({ display_name: parsed.data });
      setName(null);
      toast.success("Profile updated");
    } catch (err) {
      toast.error(friendlyError(err, "Couldn't update your profile."));
    }
  }

  if (profile.isError) return <ErrorState message={friendlyError(profile.error)} onRetry={() => profile.refetch()} />;

  return (
    <Section title="Profile" description="How your name appears in LUMA.">
      {profile.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Display name" value={value} onChange={(e) => setName(e.target.value)} error={error} maxLength={80} autoComplete="name" />
          <Field label="Email" value={user.email ?? ""} readOnly disabled hint="Your sign-in email. Contact the administrator to change it." />
          <div className="flex justify-end">
            <Button type="submit" disabled={!dirty} loading={update.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

function CreateWorkspaceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateBusinessWorkspace();
  const { setActiveWorkspace } = useWorkspace();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("MYR");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = nameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid name.");
    setError(null);
    try {
      const ws = await create.mutateAsync({ name: parsed.data, baseCurrency: currency });
      toast.success(`${ws.name} created`);
      onClose();
      setName("");
      setActiveWorkspace(ws.id);
    } catch (err) {
      setError(friendlyError(err, "Couldn't create the workspace."));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New business workspace"
      description="A separate set of accounts, transactions and reports for your business. Only you can access it."
    >
      <form onSubmit={onSubmit} className="space-y-4 pb-5">
        <Field label="Business name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={80} placeholder="e.g. Lumière Studio" />
        <div className="space-y-1.5">
          <label htmlFor="ws-currency" className="block text-sm font-medium">
            Base currency
          </label>
          <select
            id="ws-currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="h-12 w-full rounded-xl border border-border-strong bg-card px-3 text-[15px] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending}>
            Create workspace
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RenameWorkspaceDialog({ membership, onClose }: { membership: Membership | null; onClose: () => void }) {
  const rename = useRenameWorkspace();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = name ?? membership?.workspace.name ?? "";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!membership) return;
    const parsed = nameSchema.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid name.");
    try {
      await rename.mutateAsync({ id: membership.workspace.id, name: parsed.data });
      toast.success("Workspace renamed");
      setName(null);
      onClose();
    } catch (err) {
      setError(friendlyError(err, "Couldn't rename the workspace."));
    }
  }

  return (
    <Dialog open={!!membership} onClose={() => { setName(null); setError(null); onClose(); }} title="Rename workspace">
      <form onSubmit={onSubmit} className="space-y-4 pb-5">
        <Field label="Name" value={value} onChange={(e) => setName(e.target.value)} error={error} maxLength={80} />
        <div className="flex justify-end">
          <Button type="submit" loading={rename.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function WorkspacesSection() {
  const { memberships, active, setActiveWorkspace } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Membership | null>(null);
  const hasBusiness = memberships.some((m) => m.workspace.kind === "business");

  return (
    <Section
      title="Workspaces"
      description="Each workspace keeps its own accounts, transactions and reports. Data is never mixed between them."
      action={
        <Button size="sm" variant="secondary" leftIcon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
          {hasBusiness ? "New" : "Add business"}
        </Button>
      }
    >
      <ul className="-mx-2 divide-y divide-border">
        {memberships.map((m) => {
          const isActive = m.workspace.id === active.workspace.id;
          const canRename = m.role === "owner" || m.role === "admin";
          return (
            <li key={m.workspace.id} className="flex items-center gap-3 px-2 py-3">
              <WorkspaceIcon kind={m.workspace.kind} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{m.workspace.name}</p>
                <p className="text-xs text-muted">
                  {kindLabel[m.workspace.kind]} · {m.workspace.base_currency} · {roleLabel[m.role]}
                </p>
              </div>
              {isActive ? (
                <Badge tone="brand">Active</Badge>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setActiveWorkspace(m.workspace.id)}>
                  Switch
                </Button>
              )}
              {canRename && (
                <button
                  type="button"
                  onClick={() => setRenaming(m)}
                  aria-label={`Rename ${m.workspace.name}`}
                  className="grid size-11 place-items-center rounded-xl text-muted hover:bg-surface hover:text-fg"
                >
                  <Pencil className="size-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-subtle">Your personal workspace is private to you and can never be shared.</p>
      <CreateWorkspaceDialog open={creating} onClose={() => setCreating(false)} />
      <RenameWorkspaceDialog membership={renaming} onClose={() => setRenaming(null)} />
    </Section>
  );
}

function SecuritySection() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    const parsed = newPasswordSchema.safeParse(password);
    if (!parsed.success) next.password = parsed.error.issues[0]?.message;
    if (password !== confirm) next.confirm = "Passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    const { error } = await getSupabase().auth.updateUser({ password });
    setSaving(false);
    if (error) return toast.error(friendlyError(error, "Couldn't change your password."));
    setPassword("");
    setConfirm("");
    toast.success("Password changed");
  }

  return (
    <Section title="Security" description="Change the password you use to sign in.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <PasswordField label="New password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 10 characters, with upper- and lowercase letters and a number." />
        <PasswordField label="Confirm new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={!password}>
            Change password
          </Button>
        </div>
      </form>
    </Section>
  );
}

function NotificationsSection() {
  const prefsQuery = usePreferences();
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();

  async function change(patch: Partial<NotificationPrefs>) {
    try {
      await save.mutateAsync({ ...prefs, ...patch });
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't save notification settings."));
    }
  }

  return (
    <Section title="Notifications" description="Reminders appear under the bell when you open LUMA. They cover every workspace you belong to.">
      {prefsQuery.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="space-y-2">
          <Toggle label="Recurring transactions" description="Bills, salary and instalments that are due or overdue." checked={prefs.recurring} onChange={(v) => change({ recurring: v })} />
          {prefs.recurring && (
            <Select label="Remind me" size="sm" value={String(prefs.daysAhead)} onChange={(e) => change({ daysAhead: Number(e.target.value) })}>
              <option value="0">On the due date</option>
              {[1, 2, 3, 5, 7, 14].map((d) => (
                <option key={d} value={d}>
                  {d} day{d === 1 ? "" : "s"} before
                </option>
              ))}
            </Select>
          )}
          <Toggle label="Budgets" description="When spending reaches a budget's alert level, or goes over." checked={prefs.budgets} onChange={(v) => change({ budgets: v })} />
          <Toggle label="Tax filing deadline" description="From 60 days before LHDN's e-Filing deadline, until you mark the year as filed." checked={prefs.tax} onChange={(v) => change({ tax: v })} />
          <p className="pt-2 text-[13px] text-muted">
            LUMA doesn't send phone push notifications or emails yet. That needs a push service running on a schedule, which isn't set up, so reminders only show
            inside the app.
          </p>
        </div>
      )}
    </Section>
  );
}

function FinanceSection() {
  const { active } = useWorkspace();
  const links = [
    { to: "/settings/categories", icon: Shapes, label: "Categories", hint: "Income and expense categories, and how they count in totals" },
    { to: "/recurring", icon: Repeat, label: "Recurring transactions", hint: "Salary, bills, instalments and subscriptions" },
    { to: "/settings/exchange-rates", icon: Coins, label: "Exchange rates", hint: "Rates you enter, used only for combined-currency reports" },
    { to: "/reports", icon: Download, label: "Reports and data export", hint: "Profit & loss, cash flow and transactions as PDF, Excel or CSV" },
  ];
  return (
    <Section title="Finance" description={`For ${active.workspace.name}.`}>
      <ul className="-mx-2">
        {links.map(({ to, icon: Icon, label, hint }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface">
              <Icon className="size-[18px] text-brand" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{label}</span>
                <span className="block text-[13px] text-muted">{hint}</span>
              </span>
              <ChevronRight className="size-4 text-subtle" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function SettingsPage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <ProfileSection />
          <Section title="Appearance" description="Light, dark, or follow your device.">
            <ThemeSegmented />
          </Section>
          <SecuritySection />
        </div>
        <div className="space-y-4">
          <WorkspacesSection />
          <FinanceSection />
          <NotificationsSection />
          <Button variant="secondary" fullWidth size="lg" leftIcon={<LogOut className="size-[18px]" />} className="text-negative" onClick={() => setConfirmSignOut(true)}>
            Sign out
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out of LUMA?"
        description="You'll need your email and password to sign in again on this device."
        confirmLabel="Sign out"
        destructive
        loading={signingOut}
        onClose={() => setConfirmSignOut(false)}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await signOut();
            navigate("/login", { replace: true });
          } catch (e) {
            toast.error(friendlyError(e, "Couldn't sign out."));
            setSigningOut(false);
          }
        }}
      />
    </>
  );
}
