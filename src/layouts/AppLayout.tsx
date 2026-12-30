import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  BarChart3,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Plus,
  Settings,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { Input } from "@/components/common/Input";
import { useToast } from "@/components/common/Toast";
import { createWorkspace } from "@/repositories/workspace.repo";
import { newId } from "@/domain/id";
import { DEFAULT_CURRENCY, isSupportedCurrency } from "@/domain/money";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/accounts", label: "Accounts", icon: Wallet },
  { to: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { to: "/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppLayout() {
  const { user, signOut } = useAuth();
  const { workspaces, activeWorkspace, activeWorkspaceId, setActiveWorkspaceId, can } = useWorkspace();
  const navigate = useNavigate();
  const toast = useToast();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div className="flex h-full bg-canvas">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border-subtle bg-surface-solid/60 px-3 py-4 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <LogoMark />
          <span className="text-lg font-bold tracking-tight">FinanceOS</span>
        </div>

        <nav className="flex flex-1 flex-col gap-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                  isActive
                    ? "bg-primary-soft text-primary-300"
                    : "text-text-secondary hover:bg-surface hover:text-text-primary"
                }`
              }
            >
              <item.icon size={17} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border-subtle pt-3">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left transition-colors hover:bg-surface"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <Avatar name={user?.displayName ?? "U"} photoURL={user?.photoURL ?? undefined} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-text-primary">{user?.displayName ?? "Account"}</p>
                <p className="truncate text-xs text-text-muted">{user?.email ?? ""}</p>
              </div>
              <ChevronDown size={14} className="text-text-muted" />
            </button>
            {menuOpen && (
              <div role="menu" className="absolute bottom-full left-0 mb-2 w-full rounded-md border border-border bg-surface-solid py-1 shadow-dialog">
                <button
                  role="menuitem"
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                  onClick={async () => {
                    setMenuOpen(false);
                    await signOut();
                    navigate("/signin");
                  }}
                >
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 items-center justify-between gap-3 border-b border-border-subtle px-4 md:px-6">
          <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              className="flex items-center gap-2 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-hover"
            >
              <span className="max-w-[160px] truncate sm:max-w-xs">
                {activeWorkspace?.name ?? "Select workspace"}
              </span>
              <ChevronDown size={14} className="text-text-muted" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {can("accounts.manage") && (
              <Button size="sm" variant="subtle" onClick={() => setCreateOpen(true)}>
                <Plus size={14} /> New workspace
              </Button>
            )}
            <div className="md:hidden">
              <Avatar name={user?.displayName ?? "U"} photoURL={user?.photoURL ?? undefined} />
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto scrollbar-slim px-4 pb-24 pt-5 md:px-6 md:pb-8">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Primary mobile"
          className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border-subtle bg-surface-solid/95 backdrop-blur-glass md:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium ${
                  isActive ? "text-primary-300" : "text-text-muted"
                }`
              }
            >
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Workspace switcher */}
      <Modal open={switcherOpen} onClose={() => setSwitcherOpen(false)} title="Your workspaces">
        <div className="space-y-2">
          {workspaces.length === 0 && (
            <p className="text-sm text-text-muted">No workspaces yet. Create one to get started.</p>
          )}
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              type="button"
              onClick={() => {
                setActiveWorkspaceId(ws.id);
                setSwitcherOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-md border px-4 py-3 text-left text-sm transition-colors ${
                ws.id === activeWorkspaceId
                  ? "border-primary-500/50 bg-primary-soft text-primary-300"
                  : "border-border bg-surface-hover text-text-primary hover:bg-surface-active"
              }`}
            >
              <span className="font-medium">{ws.name}</span>
              <span className="text-xs text-text-muted">{ws.currency}</span>
            </button>
          ))}
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setSwitcherOpen(false);
              setCreateOpen(true);
            }}
          >
            <Plus size={15} /> Create new workspace
          </Button>
        </div>
      </Modal>

      <CreateWorkspaceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setActiveWorkspaceId(id);
          setCreateOpen(false);
          toast.success("Workspace created");
        }}
      />
    </div>
  );
}

export function CreateWorkspaceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!user) return;
    if (!name.trim()) {
      setError("Please enter a workspace name.");
      return;
    }
    if (!isSupportedCurrency(currency)) {
      setError("Unsupported currency code.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const idempotencyKey = newId("ws-create");
      const wsId = await createWorkspace({
        uid: user.uid,
        displayName: user.displayName ?? "New user",
        photoURL: user.photoURL,
        name: name.trim(),
        currency,
      });
      void idempotencyKey;
      onCreated(wsId);
      setName("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create workspace");
      toast.error("Could not create workspace");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create workspace"
      description="A workspace holds its own accounts, transactions and members (personal, family, or business)."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <Input
          label="Workspace name"
          placeholder="e.g. Personal, Family, My Business"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          maxLength={120}
          autoFocus
        />
        <Input
          label="Currency (ISO 4217)"
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          maxLength={3}
          suffix={currency}
          hint="INR is the default. Changing later is allowed but existing entries keep their currency."
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Create workspace
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function LogoMark() {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-primary-500/15 text-primary-400 shadow-[0_0_16px_rgba(16,185,129,0.25)]">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
        <path d="M4 17V7h4.5c2.2 0 3.8 1.6 3.8 3.8S10.7 14.6 8.5 14.6H7V17H4Zm3-4.6h.4c1 0 1.7-.6 1.7-1.6s-.7-1.6-1.7-1.6H7v3.2Z" fill="currentColor" />
        <path d="M14.5 7h5v2h-5V7Zm0 3.3h5v1.6h-5v-1.6Zm0 3.4h5V17h-5v-2.3Z" fill="currentColor" opacity="0.65" />
      </svg>
    </span>
  );
}

function Avatar({ name, photoURL }: { name: string; photoURL?: string }) {
  if (photoURL) {
    return <img src={photoURL} alt="" className="h-8 w-8 rounded-full border border-border" referrerPolicy="no-referrer" />;
  }
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-300">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
