import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout, LogoMark } from "@/layouts/AppLayout";
import { useAuth } from "./providers/AuthProvider";
import { useWorkspace } from "./providers/WorkspaceProvider";
import { SignInPage } from "@/features/auth/pages/SignInPage";
import { OnboardingPage } from "@/features/workspaces/pages/OnboardingPage";
import { DashboardPage } from "@/features/dashboard/pages/DashboardPage";
import { AccountsPage } from "@/features/accounts/pages/AccountsPage";
import { TransactionsPage } from "@/features/transactions/pages/TransactionsPage";
import { BudgetsPage } from "@/features/budgets/pages/BudgetsPage";
import { ReportsPage } from "@/features/reports/pages/ReportsPage";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";

export function SplashScreen({ message = "Loading…" }: { message?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-canvas">
      <div className="animate-pulse">
        <LogoMark />
      </div>
      <p className="text-sm text-text-muted">{message}</p>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === "initializing") return <SplashScreen />;
  if (status === "signed-out") return <Navigate to="/signin" replace />;
  return <>{children}</>;
}

/** Routes that additionally need an active workspace; otherwise onboarding. */
function RequireWorkspace({ children }: { children: ReactNode }) {
  const { activeWorkspaceId, workspacesLoading, workspaces } = useWorkspace();
  if (workspacesLoading) return <SplashScreen />;
  if (!activeWorkspaceId || workspaces.length === 0) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/signin" element={<SignInPage />} />
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        }
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <RequireWorkspace>
              <AppLayout />
            </RequireWorkspace>
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="accounts" element={<AccountsPage />} />
        <Route path="transactions" element={<TransactionsPage />} />
        <Route path="budgets" element={<BudgetsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
