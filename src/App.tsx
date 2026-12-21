import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { RouteError } from "@/components/RouteError";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { UpdatePasswordPage } from "@/features/auth/UpdatePasswordPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { ThemeProvider, useTheme } from "@/features/theme/ThemeProvider";
import { WorkspaceProvider } from "@/features/workspaces/WorkspaceProvider";
import { env } from "@/lib/env";
import { queryClient } from "@/lib/queryClient";
import { DashboardPage } from "@/pages/DashboardPage";
import {
  AccountsPage,
  BudgetsPage,
  ReceiptsPage,
  ReportsPage,
  TaxPage,
  TransactionsPage,
} from "@/pages/modules";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { SetupRequiredPage } from "@/pages/SetupRequiredPage";

const router = createBrowserRouter([
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    errorElement: <RouteError />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/forgot-password", element: <ForgotPasswordPage /> },
      { path: "/update-password", element: <UpdatePasswordPage /> },
      {
        element: (
          <RequireAuth>
            <WorkspaceProvider>
              <AppShell />
            </WorkspaceProvider>
          </RequireAuth>
        ),
        errorElement: <RouteError />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "transactions", element: <TransactionsPage /> },
          { path: "accounts", element: <AccountsPage /> },
          { path: "budgets", element: <BudgetsPage /> },
          { path: "receipts", element: <ReceiptsPage /> },
          { path: "reports", element: <ReportsPage /> },
          { path: "tax", element: <TaxPage /> },
          { path: "settings", element: <SettingsPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

function ThemedToaster() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="top-center"
      offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      toastOptions={{ className: "!rounded-2xl !font-sans" }}
    />
  );
}

export function App() {
  return (
    <ThemeProvider>
      {env.ok ? (
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      ) : (
        <SetupRequiredPage problem={env.problem} />
      )}
      <ThemedToaster />
      <UpdatePrompt />
    </ThemeProvider>
  );
}
