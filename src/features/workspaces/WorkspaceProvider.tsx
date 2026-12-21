import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { FullScreenLoader } from "@/components/ui/Spinner";
import { friendlyError } from "@/lib/errors";
import { useUser } from "@/features/auth/AuthProvider";
import { usePreferences, useUpdatePreferences } from "@/features/account/api";
import { useMemberships, type Membership } from "./api";

interface WorkspaceContextValue {
  memberships: Membership[];
  active: Membership;
  setActiveWorkspace: (workspaceId: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const storageKey = (userId: string) => `luma.ws.${userId}`;

function readStored(userId: string): string | null {
  try {
    return localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
}

/**
 * Holds the currently selected workspace. Everything workspace-scoped reads
 * `active.workspace.id` from here and includes it in its query key.
 * The chosen workspace is only ever one the user is a member of.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const user = useUser();
  const memberships = useMemberships();
  const prefs = usePreferences();
  const updatePrefs = useUpdatePreferences();
  const [selectedId, setSelectedId] = useState<string | null>(() => readStored(user.id));

  const list = memberships.data;

  // Resolve: local choice → server-remembered choice → personal workspace.
  const active = useMemo(() => {
    if (!list || list.length === 0) return null;
    const byId = (id: string | null | undefined) => (id ? list.find((m) => m.workspace.id === id) : undefined);
    return (
      byId(selectedId) ??
      byId(prefs.data?.last_workspace_id) ??
      list.find((m) => m.workspace.kind === "personal") ??
      list[0]!
    );
  }, [list, selectedId, prefs.data?.last_workspace_id]);

  const { mutate: persistPrefs } = updatePrefs;
  const setActiveWorkspace = useCallback(
    (workspaceId: string) => {
      // No membership check needed here: `active` only ever resolves to a
      // workspace in the user's membership list, and RLS rejects saving a
      // workspace the user doesn't belong to.
      setSelectedId(workspaceId);
      try {
        localStorage.setItem(storageKey(user.id), workspaceId);
      } catch {
        /* storage unavailable */
      }
      // Remember across devices. Failure is non-blocking: the choice is
      // already stored locally.
      persistPrefs(
        { last_workspace_id: workspaceId },
        { onError: (e) => import.meta.env.DEV && console.warn("Couldn't save workspace preference", e) },
      );
    },
    [persistPrefs, user.id],
  );

  // Keep <title> informative when switching.
  useEffect(() => {
    if (active) document.title = `LUMA · ${active.workspace.name}`;
  }, [active]);

  if (memberships.isPending || prefs.isPending) return <FullScreenLoader />;

  if (memberships.isError) {
    return (
      <div className="mx-auto max-w-md p-6 pt-24">
        <ErrorState
          message={friendlyError(memberships.error, "Couldn't load your workspaces.")}
          onRetry={() => memberships.refetch()}
        />
      </div>
    );
  }

  if (!active) {
    return (
      <div className="mx-auto max-w-md p-6 pt-24">
        <EmptyState
          icon={Building2}
          title="No workspace found"
          description="Your account doesn't have a workspace yet. This normally happens automatically when an account is created — please contact the administrator."
          action={
            <Button variant="secondary" onClick={() => memberships.refetch()}>
              Check again
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider value={{ memberships: list ?? [], active, setActiveWorkspace }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return ctx;
}
