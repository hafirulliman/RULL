import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: (count, error) => {
        const status = (error as { status?: number })?.status;
        if (status && status >= 400 && status < 500) return false;
        return count < 2;
      },
      refetchOnWindowFocus: true,
    },
  },
});

/**
 * Query keys. Anything that belongs to a workspace MUST start with
 * ["ws", workspaceId, ...] so switching workspaces can never show cached data
 * from another workspace, and so a workspace's cache can be dropped in one go.
 */
export const qk = {
  profile: (userId: string) => ["user", userId, "profile"] as const,
  preferences: (userId: string) => ["user", userId, "preferences"] as const,
  memberships: (userId: string) => ["user", userId, "memberships"] as const,
  ws: (workspaceId: string) => ["ws", workspaceId] as const,
};
