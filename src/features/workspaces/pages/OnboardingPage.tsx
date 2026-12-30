import { Navigate, useNavigate } from "react-router-dom";
import { Plus, Users } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { Button } from "@/components/common/Button";
import { LogoMark, CreateWorkspaceModal } from "@/layouts/AppLayout";
import { useState } from "react";
import { ROLE_LABELS } from "@/types/security";

export function OnboardingPage() {
  const { status } = useAuth();
  const { workspaces, workspacesLoading, setActiveWorkspaceId } = useWorkspace();
  const [createOpen, setCreateOpen] = useState(workspaces.length === 0);
  const navigate = useNavigate();

  if (status === "initializing" || workspacesLoading) return null;
  const firstWorkspace = workspaces[0];
  if (workspaces.length > 0 && firstWorkspace) {
    // Returning user without an active workspace choice: pick the first.
    setActiveWorkspaceId(firstWorkspace.id);
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="flex h-full items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md">
        <div className="glass-card animate-scale-in p-8 text-center">
          <div className="mb-4 flex justify-center">
            <LogoMark />
          </div>
          <h1 className="text-xl font-bold text-text-primary">Create your first workspace</h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            A workspace is a fully isolated financial space — for yourself, your family, or your business.
            Accounts, transactions, budgets and members live inside it.
          </p>
          <ul className="mx-auto mt-5 space-y-2 text-left text-sm text-text-secondary">
            <li className="flex items-start gap-2">
              <Users size={16} className="mt-0.5 shrink-0 text-primary-400" />
              You become the <strong className="text-text-primary">{ROLE_LABELS.OWNER}</strong> with full control.
            </li>
            <li className="flex items-start gap-2">
              <Plus size={16} className="mt-0.5 shrink-0 text-primary-400" />
              You can invite others with roles later in Settings.
            </li>
          </ul>
          <Button className="mt-6 w-full" size="lg" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> Create workspace
          </Button>
        </div>
      </div>
      <CreateWorkspaceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setActiveWorkspaceId(id);
          navigate("/dashboard");
        }}
      />
    </div>
  );
}
