import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, ShieldCheck, Trash2 } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { useWorkspace, fetchMembers, type MemberRecord } from "@/app/providers/WorkspaceProvider";
import { useAccounts, useCategories, useTransactions } from "@/hooks/useLiveData";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardHeader } from "@/components/common/Card";
import { Input } from "@/components/common/Input";
import { EmptyState, SkeletonLines } from "@/components/common/States";
import { useToast } from "@/components/common/Toast";
import { renameWorkspace } from "@/repositories/workspace.repo";
import { updateCategory, createCategory, deleteCategory } from "@/repositories/category.repo";
import { ROLE_LABELS, type RoleId } from "@/types/security";
import { describeError } from "@/services/errors";
import { downloadTextFile } from "@/domain/reporting";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { deleteWorkspaceCascade } from "@/repositories/workspace.repo";
import { getFirebase } from "@/lib/firebase";
import { collection, getDocs, orderBy as fbOrderBy, query as fbQuery, limit as fbLimit } from "firebase/firestore";
import { tsToIso } from "@/services/mapper";

interface AuditRow {
  id: string;
  actorId: string;
  action: string;
  summary?: string;
  createdAt?: string;
}

export function SettingsPage() {
  const { user } = useAuth();
  const { activeWorkspace, member, can } = useWorkspace();
  const accounts = useAccounts(activeWorkspace?.id ?? null);
  const categories = useCategories(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 500);
  const toast = useToast();
  const [members, setMembers] = useState<MemberRecord[] | null>(null);
  const [audit, setAudit] = useState<AuditRow[] | null>(null);
  const [name, setName] = useState(activeWorkspace?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [categoryKind, setCategoryKind] = useState<"expense" | "income">("expense");
  const [categoryDeleteTarget, setCategoryDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [wsDeleteConfirm, setWsDeleteConfirm] = useState("");
  const [wsDeleteOpen, setWsDeleteOpen] = useState(false);
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);

  useEffect(() => {
    setName(activeWorkspace?.name ?? "");
  }, [activeWorkspace?.name]);

  const loadMembers = useCallback(async () => {
    if (!activeWorkspace) return;
    try {
      setMembers(await fetchMembers(activeWorkspace.id));
    } catch {
      setMembers(null);
    }
  }, [activeWorkspace]);

  const loadAudit = useCallback(async () => {
    if (!activeWorkspace || !can("audit.read")) return;
    const { db } = getFirebase();
    try {
      const snap = await getDocs(
        fbQuery(collection(db, "workspaces", activeWorkspace.id, "auditLogs"), fbOrderBy("createdAt", "desc"), fbLimit(30)),
      );
      const rows: AuditRow[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        rows.push({
          id: d.id,
          actorId: (data.actorId as string) ?? "",
          action: (data.action as string) ?? "",
          summary: (data.summary as string) ?? undefined,
          createdAt: tsToIso(data.createdAt),
        });
      });
      setAudit(rows);
    } catch {
      setAudit(null);
    }
  }, [activeWorkspace, can]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  async function saveName() {
    if (!activeWorkspace || !user) return;
    if (!name.trim() || name.trim() === activeWorkspace.name) return;
    setSavingName(true);
    try {
      await renameWorkspace(activeWorkspace.id, user.uid, name.trim());
      toast.success("Workspace renamed");
    } catch (e) {
      toast.error(describeError(e).message);
    } finally {
      setSavingName(false);
    }
  }

  async function addCategory() {
    if (!activeWorkspace || !user || !newCategory.trim()) return;
    try {
      await createCategory({
        workspaceId: activeWorkspace.id,
        actorUid: user.uid,
        name: newCategory.trim(),
        kind: categoryKind,
      });
      setNewCategory("");
      toast.success("Category added");
    } catch (e) {
      toast.error(describeError(e).message);
    }
  }

  async function toggleArchive(categoryId: string, archived: boolean) {
    if (!activeWorkspace) return;
    try {
      await updateCategory({ workspaceId: activeWorkspace.id, categoryId, archived });
      toast.success(archived ? "Category archived — history kept intact" : "Category restored");
    } catch (e) {
      toast.error(describeError(e).message);
    }
  }

  async function confirmDeleteCategory() {
    if (!categoryDeleteTarget || !user || !activeWorkspace) return;
    setDeletingCategory(true);
    try {
      await deleteCategory({
        workspaceId: activeWorkspace.id,
        categoryId: categoryDeleteTarget.id,
        actorUid: user.uid,
        name: categoryDeleteTarget.name,
      });
      toast.success("Category deleted");
      setCategoryDeleteTarget(null);
    } catch (e) {
      toast.error(describeError(e).message);
    } finally {
      setDeletingCategory(false);
    }
  }

  async function confirmDeleteWorkspace() {
    if (!activeWorkspace || !user) return;
    if (wsDeleteConfirm !== activeWorkspace.name) return;
    setDeletingWorkspace(true);
    try {
      await deleteWorkspaceCascade(activeWorkspace.id, user.uid);
      window.location.reload();
    } catch (e) {
      toast.error(describeError(e).message);
      setDeletingWorkspace(false);
    }
  }

  function exportJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspace: activeWorkspace,
      accounts: accounts.data ?? [],
      transactions: transactions.data ?? [],
      categories: categories.data ?? [],
    };
    downloadTextFile(`financeos-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), "application/json");
    toast.success("JSON backup downloaded");
  }

  const actorNames = new Map((members ?? []).map((m) => [m.uid, m.displayName]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-text-primary">Settings</h1>
        <p className="text-sm text-text-muted">Workspace, members, categories and data</p>
      </div>

      {/* Workspace */}
      <Card>
        <CardHeader title="Workspace" subtitle={activeWorkspace ? `ID: ${activeWorkspace.id}` : undefined} />
        {activeWorkspace && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[240px] flex-1">
              <Input
                label="Workspace name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!can("workspace.manage")}
              />
            </div>
            <div className="pb-1 text-sm text-text-muted">
              Currency: <span className="num text-text-primary">{activeWorkspace.currency}</span>
            </div>
            {can("workspace.manage") && (
              <Button size="sm" loading={savingName} onClick={() => void saveName()}>
                Save
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* Your role */}
      <Card>
        <CardHeader title="Your access" subtitle="Permissions come from your workspace role (enforced by Firestore rules)" />
        {member ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">
              <ShieldCheck size={12} /> {ROLE_LABELS[member.roleId]}
            </Badge>
            {member.permissionKeys.map((p) => (
              <Badge key={p} tone="neutral">
                {p}
              </Badge>
            ))}
          </div>
        ) : (
          <SkeletonLines rows={1} />
        )}
      </Card>

      {/* Members */}
      <Card>
        <CardHeader title="Members" subtitle="Roles snapshot — invitation flows are documented in MANUAL_SETUP_REQUIRED.md" />
        {members === null ? (
          <SkeletonLines rows={2} />
        ) : members.length === 0 ? (
          <EmptyState title="No members found" />
        ) : (
          <ul className="divide-y divide-border-subtle">
            {members.map((m) => (
              <li key={m.uid} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    {m.displayName} {m.uid === user?.uid && <span className="text-xs text-text-muted">(you)</span>}
                  </p>
                  <p className="text-xs text-text-muted">{m.uid.slice(0, 14)}…</p>
                </div>
                <Badge tone={m.roleId === "OWNER" ? "primary" : "neutral"}>{ROLE_LABELS[m.roleId as RoleId] ?? m.roleId}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Categories */}
      <Card>
        <CardHeader title="Categories" subtitle="Custom display labels — archiving never breaks historical transactions" />
        {can("categories.manage") && (
          <div className="mb-4 flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Input label="New category" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Pet care" />
            </div>
            <div className="w-32">
              <select
                aria-label="Category kind"
                value={categoryKind}
                onChange={(e) => setCategoryKind(e.target.value as "expense" | "income")}
                className="h-10 w-full rounded-sm border border-border bg-surface-hover px-3 text-sm text-text-primary"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void addCategory()}>
              Add
            </Button>
          </div>
        )}
        {categories.isLoading ? (
          <SkeletonLines rows={4} />
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(categories.data ?? []).map((c) => (
              <li key={c.id} className="flex items-center justify-between rounded-md border border-border-subtle bg-surface-hover px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-text-primary">{c.name}</span>
                  <Badge tone={c.kind === "income" ? "income" : "expense"}>{c.kind}</Badge>
                  {c.archived && <Badge tone="neutral">archived</Badge>}
                </div>
                {can("categories.manage") && (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => void toggleArchive(c.id, !c.archived)}>
                      {c.archived ? "Restore" : "Archive"}
                    </Button>
                    <Button size="sm" variant="ghost" title="Delete category" onClick={() => setCategoryDeleteTarget({ id: c.id, name: c.name })}>
                      <Trash2 size={14} className="text-danger" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Audit log */}
      {can("audit.read") && (
        <Card>
          <CardHeader title="Audit log" subtitle="Append-only — last 30 events" />
          {audit === null ? (
            <SkeletonLines rows={3} />
          ) : audit.length === 0 ? (
            <EmptyState title="No audit events yet" />
          ) : (
            <ul className="divide-y divide-border-subtle">
              {audit.map((row) => (
                <li key={row.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-text-primary">
                      {row.summary || row.action}{" "}
                      <span className="text-xs text-text-muted">by {actorNames.get(row.actorId) ?? row.actorId.slice(0, 10)}</span>
                    </span>
                    <span className="shrink-0 text-xs text-text-muted">
                      {row.createdAt ? new Date(row.createdAt).toLocaleString() : ""}
                    </span>
                  </div>
                  <Badge tone="neutral" className="mt-1">
                    {row.action}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={!!categoryDeleteTarget}
        onClose={() => setCategoryDeleteTarget(null)}
        onConfirm={() => void confirmDeleteCategory()}
        loading={deletingCategory}
        title="Delete this category?"
        message={
          categoryDeleteTarget
            ? `"${categoryDeleteTarget.name}" will be permanently removed. Historical transactions keep the category id, so the ledger stays intact.`
            : ""
        }
        confirmLabel="Delete category"
      />

      {/* Danger zone */}
      {can("workspace.delete") && activeWorkspace && (
        <Card className="border-danger/30">
          <CardHeader
            title={<span className="flex items-center gap-2 text-danger"><AlertTriangle size={16} /> Danger zone</span>}
            subtitle="Deleting the workspace permanently removes ALL its data — accounts, transactions, budgets, members, audit history."
          />
          {!wsDeleteOpen ? (
            <Button variant="danger" onClick={() => { setWsDeleteOpen(true); setWsDeleteConfirm(""); }}>
              Delete this workspace
            </Button>
          ) : (
            <div className="space-y-3">
              <Input
                label={`Type "${activeWorkspace.name}" to confirm`}
                value={wsDeleteConfirm}
                onChange={(e) => setWsDeleteConfirm(e.target.value)}
                placeholder={activeWorkspace.name}
                error={wsDeleteConfirm && wsDeleteConfirm !== activeWorkspace.name ? "Name does not match" : undefined}
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setWsDeleteOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  loading={deletingWorkspace}
                  disabled={wsDeleteConfirm !== activeWorkspace.name}
                  onClick={() => void confirmDeleteWorkspace()}
                >
                  Delete permanently
                </Button>
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] text-text-muted">
            For very large workspaces the cascade may take a while. This action cannot be undone.
          </p>
        </Card>
      )}

      {/* Data export */}
      <Card>
        <CardHeader title="Data export" subtitle="Client-side export — nothing leaves your browser except the file you download" />
        <Button
          variant="secondary"
          onClick={exportJsonBackup}
          disabled={!transactions.data || !can("reports.export")}
        >
          <Download size={15} /> Download JSON backup
        </Button>
      </Card>
    </div>
  );
}
