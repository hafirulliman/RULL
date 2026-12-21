import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { FullScreenLoader } from "@/components/ui/Spinner";
import { useAuth } from "./AuthProvider";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initialising, recovering } = useAuth();
  const location = useLocation();

  if (initialising) return <FullScreenLoader />;
  if (recovering) return <Navigate to="/update-password" replace />;
  if (!user) {
    const from = location.pathname + location.search;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <>{children}</>;
}
