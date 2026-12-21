import { LogOut, Monitor, Moon, Settings, Sun } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { friendlyError } from "@/lib/errors";
import { useProfile } from "@/features/account/api";
import { useAuth, useUser } from "@/features/auth/AuthProvider";
import { useTheme, type ThemeChoice } from "@/features/theme/ThemeProvider";
import { useUpdatePreferences } from "@/features/account/api";

export function initials(name: string | undefined): string {
  if (!name) return "·";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "·";
}

export function Avatar({ name, size = 36 }: { name?: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#F2B33D] to-brand text-[13px] font-semibold text-white"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

const themeOptions: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Auto", icon: Monitor },
];

export function ThemeSegmented() {
  const { theme, setTheme } = useTheme();
  const updatePrefs = useUpdatePreferences();
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1" role="radiogroup" aria-label="Theme">
      {themeOptions.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => {
            setTheme(value);
            updatePrefs.mutate({ theme: value }, { onError: (e) => toast.error(friendlyError(e, "Couldn't save theme.")) });
          }}
          className={cn(
            "flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors",
            theme === value ? "bg-card text-fg shadow-card" : "text-muted hover:text-fg",
          )}
        >
          <Icon className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}

function MenuBody({ onDone }: { onDone: () => void }) {
  const user = useUser();
  const profile = useProfile();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Avatar name={profile.data?.display_name} size={44} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{profile.data?.display_name ?? " "}</p>
          <p className="truncate text-sm text-muted">{user.email}</p>
        </div>
      </div>
      <ThemeSegmented />
      <div className="space-y-1">
        <Link
          to="/settings"
          onClick={onDone}
          className="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium hover:bg-surface"
        >
          <Settings className="size-[18px] text-muted" /> Settings
        </Link>
        <button
          type="button"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            try {
              await signOut();
              navigate("/login", { replace: true });
            } catch (e) {
              toast.error(friendlyError(e, "Couldn't sign out."));
              setSigningOut(false);
            }
          }}
          className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-negative hover:bg-negative-soft disabled:opacity-50"
        >
          <LogOut className="size-[18px]" /> Sign out
        </button>
      </div>
    </div>
  );
}

export function UserMenu({ compact }: { compact?: boolean }) {
  const profile = useProfile();
  const user = useUser();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Account menu"
        className={cn(
          "flex items-center gap-3 rounded-xl text-left",
          compact ? "size-11 justify-center" : "w-full p-1.5 hover:bg-surface",
        )}
      >
        <Avatar name={profile.data?.display_name} size={compact ? 34 : 36} />
        {!compact && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{profile.data?.display_name ?? " "}</span>
            <span className="block truncate text-xs text-muted">{user.email}</span>
          </span>
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Account">
        <MenuBody onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
