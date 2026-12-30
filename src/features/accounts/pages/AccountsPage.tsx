import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { useAuth } from "@/app/providers/AuthProvider";
import { useAccounts, useTransactions } from "@/hooks/useLiveData";
import { computeAllBalances } from "@/domain/accounting";
import { formatMoney } from "@/domain/money";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { EmptyState, ErrorState, SkeletonLines } from "@/components/common/States";
import { Input, Select, TextArea } from "@/components/common/Input";
import { Modal } from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { createAccount, deleteAccount, updateAccount } from "@/repositories/account.repo";
import { describeError } from "@/services/errors";
import { ACCOUNT_KIND_LABELS } from "@/lib/labels";
import type { AccountKind, AccountGroup } from "@/types";
import { accountGroup } from "@/domain/accounting";
import { parseAmountToMinor } from "@/domain/money";

const GROUP_TITLES: Record<AccountGroup, string> = {
  cash: "Cash & bank",
  asset: "Assets & investments",
  liability: "Liabilities & credit",
};

export function AccountsPage() {
  const { activeWorkspace } = useWorkspace();
  const { can } = useWorkspace();
  const accounts = useAccounts(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 500);
  const toast = useToast();
  const { user } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const currency = activeWorkspace?.currency ?? "INR";

  const balances = useMemo(() => {
    if (!accounts.data || !transactions.data) return new Map();
    return computeAllBalances(accounts.data, transactions.data);
  }, [accounts.data, transactions.data]);

  const grouped = useMemo(() => {
    const groups: Record<AccountGroup, typeof accountsData> = { cash: [], asset: [], liability: [] };
    const accountsData = accounts.data ?? [];
    for (const account of accountsData) {
      groups[accountGroup(account.kind)].push(account);
    }
    return groups;
  }, [accounts.data]);

  const canManage = can("accounts.manage");

  async function toggleArchive(accountId: string, name: string, archived: boolean) {
    if (!activeWorkspace) return;
    try {
      await updateAccount({ workspaceId: activeWorkspace.id, accountId, name, archived, actorUid: "" });
      toast.success(archived ? "Account restored" : "Account archived");
    } catch (error) {
      const info = describeError(error);
      toast.error(`${info.title}: ${info.message}`);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !user || !activeWorkspace) return;
    setDeleting(true);
    try {
      await deleteAccount({ workspaceId: activeWorkspace.id, accountId: deleteTarget.id, actorUid: user.uid, name: deleteTarget.name });
      toast.success("Account deleted");
      setDeleteTarget(null);
    } catch (error) {
      const info = describeError(error);
      toast.error(`${info.title}: ${info.message}`);
    } finally {
      setDeleting(false);
    }
  }

  if (accounts.error) {
    return <ErrorState message="Could not load accounts." onRetry={() => void accounts.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Accounts</h1>
          <p className="text-sm text-text-muted">Balances are derived from your ledger, never stored twice</p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> New account
          </Button>
        )}
      </div>

      {accounts.isLoading ? (
        <SkeletonLines rows={5} />
      ) : (accounts.data?.length ?? 0) === 0 ? (
        <EmptyState
          title="No accounts yet"
          description="Add a bank account, wallet or credit card to start recording your finances."
          action={canManage ? <Button size="sm" onClick={() => setCreateOpen(true)}>Create account</Button> : undefined}
        />
      ) : (
        (Object.keys(GROUP_TITLES) as AccountGroup[]).map((group) =>
          grouped[group].length === 0 ? null : (
            <Card key={group}>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">
                {GROUP_TITLES[group]}
              </h2>
              <ul className="divide-y divide-border-subtle">
                {grouped[group].map((account) => {
                  const balance = balances.get(account.id);
                  const value = balance ? balance.balanceMinor : account.openingBalanceMinor;
                  return (
                    <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-text-primary">{account.name}</span>
                          <Badge tone={account.kind === "credit_card" || account.kind === "loan" || account.kind === "liability" ? "warning" : account.kind === "investment" || account.kind === "asset" || account.kind === "receivable_loan" ? "investment" : "primary"}>
                            {ACCOUNT_KIND_LABELS[account.kind]}
                          </Badge>
                          {account.archived && <Badge tone="neutral">Archived</Badge>}
                        </div>
                        {account.note && <p className="mt-0.5 text-xs text-text-muted">{account.note}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`num text-sm font-semibold ${value < 0 ? "text-danger" : "text-text-primary"}`}>
                          {formatMoney(value, account.currency)}
                        </span>
                        {canManage && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              title={account.archived ? "Restore account" : "Archive account"}
                              onClick={() => void toggleArchive(account.id, account.name, !account.archived)}
                            >
                              {account.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Delete account"
                              onClick={() => setDeleteTarget({ id: account.id, name: account.name })}
                            >
                              <Trash2 size={14} className="text-danger" />
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ),
        )
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title="Delete this account?"
        message={
          deleteTarget
            ? `"${deleteTarget.name}" will be permanently removed. Existing transactions keep the account id in history (they still balance), but their labels will show as unknown account.`
            : ""
        }
        confirmLabel="Delete account"
      />

      {activeWorkspace && createOpen && (
        <CreateAccountModal
          open={createOpen}
          currency={currency}
          onClose={() => setCreateOpen(false)}
          workspaceId={activeWorkspace.id}
        />
      )}
    </div>
  );
}

function CreateAccountModal({
  open,
  onClose,
  workspaceId,
  currency,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  currency: string;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("bank");
  const [opening, setOpening] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!user) return;
    if (!name.trim()) {
      setError("Please enter an account name.");
      return;
    }
    let openingMinor = 0;
    if (opening.trim()) {
      try {
        openingMinor = parseAmountToMinor(opening);
      } catch {
        setError("Invalid opening balance — use a positive amount like 1250.50.");
        return;
      }
    }
    setLoading(true);
    setError(null);
    try {
      await createAccount({
        workspaceId,
        actorUid: user.uid,
        name: name.trim(),
        kind,
        currency,
        openingBalanceMinor: openingMinor,
        note: note.trim() || undefined,
      });
      toast.success("Account created");
      setName("");
      setOpening("");
      setNote("");
      onClose();
    } catch (e) {
      const info = describeError(e);
      setError(`${info.title}: ${info.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create account" description="Accounts can be archived later but never deleted, keeping your ledger complete.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <Input label="Account name" value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} maxLength={120} autoFocus placeholder="e.g. HDFC Savings, Cash in hand" />
        <Select label="Account type" value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
          {(Object.keys(ACCOUNT_KIND_LABELS) as AccountKind[]).map((k) => (
            <option key={k} value={k}>
              {ACCOUNT_KIND_LABELS[k]}
            </option>
          ))}
        </Select>
        <Input label={`Opening balance (${currency})`} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} hint="For credit cards or loans, enter the outstanding amount." placeholder="0.00" />
        <TextArea label="Note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Create account
          </Button>
        </div>
      </form>
    </Modal>
  );
}
