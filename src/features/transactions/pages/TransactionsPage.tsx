import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Pencil, Repeat, Trash2, Undo2 } from "lucide-react";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { useAuth } from "@/app/providers/AuthProvider";
import { useAccounts, useCategories, useTransactions } from "@/hooks/useLiveData";
import { Badge, type BadgeTone } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { EmptyState, ErrorState, SkeletonLines } from "@/components/common/States";
import { Select, Input } from "@/components/common/Input";
import { Modal } from "@/components/common/Modal";
import { Amount, TYPE_COLORS } from "@/components/common/Amount";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useToast } from "@/components/common/Toast";
import { deleteTransaction, reverseTransaction } from "@/repositories/transaction.repo";
import { describeError } from "@/services/errors";
import { TYPE_LABELS } from "@/lib/labels";
import { TransactionDialog, type DialogKind } from "../components/TransactionDialog";
import { EditTransactionDialog } from "../components/EditTransactionDialog";
import type { LedgerTransaction, TransactionType } from "@/types";

const TYPE_TONES: Partial<Record<TransactionType, BadgeTone>> = {
  income: "income",
  expense: "expense",
  refund: "income",
  transfer: "transfer",
  credit_card_payment: "transfer",
  loan_repayment_made: "transfer",
  reversal: "neutral",
};

export function TransactionsPage() {
  const { activeWorkspace } = useWorkspace();
  const { user } = useAuth();
  const accounts = useAccounts(activeWorkspace?.id ?? null);
  const categories = useCategories(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 200);
  const toast = useToast();

  const [dialogKind, setDialogKind] = useState<DialogKind | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [reversalTarget, setReversalTarget] = useState<LedgerTransaction | null>(null);
  const [reversing, setReversing] = useState(false);
  const [editTarget, setEditTarget] = useState<LedgerTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LedgerTransaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const accountName = useMemo(() => {
    const map = new Map((accounts.data ?? []).map((a) => [a.id, a.name]));
    return (id: string) => map.get(id) ?? id;
  }, [accounts.data]);

  const categoryName = useMemo(() => {
    const map = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
    return (id: string | undefined) => (id ? (map.get(id) ?? "Archived category") : "");
  }, [categories.data]);

  const filtered = useMemo(() => {
    let list = transactions.data ?? [];
    if (typeFilter) list = list.filter((t) => t.type === typeFilter);
    if (categoryFilter) list = list.filter((t) => t.categoryId === categoryFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (t) =>
          (t.note ?? "").toLowerCase().includes(q) ||
          categoryName(t.categoryId).toLowerCase().includes(q) ||
          t.lines.some((l) => accountName(l.accountId).toLowerCase().includes(q)),
      );
    }
    return list;
  }, [transactions.data, typeFilter, categoryFilter, search, categoryName, accountName]);

  async function confirmReversal() {
    if (!reversalTarget || !user || !activeWorkspace) return;
    setReversing(true);
    try {
      await reverseTransaction({
        workspaceId: activeWorkspace.id,
        originalTransactionId: reversalTarget.id,
        actor: { uid: user.uid, displayName: user.displayName ?? "Member" },
        reason: `Reversal of ${TYPE_LABELS[reversalTarget.type] ?? reversalTarget.type} dated ${reversalTarget.date}`,
      });
      toast.success("Transaction reversed");
      setReversalTarget(null);
    } catch (error) {
      const info = describeError(error);
      toast.error(`${info.title}: ${info.message}`);
    } finally {
      setReversing(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !user || !activeWorkspace) return;
    setDeleting(true);
    try {
      const total = deleteTarget.lines.reduce((s, l) => s + (l.effect === 1 ? l.amountMinor : -l.amountMinor), 0);
      await deleteTransaction({
        workspaceId: activeWorkspace.id,
        transactionId: deleteTarget.id,
        actor: { uid: user.uid, displayName: user.displayName ?? "Member" },
        summary: `Deleted ${TYPE_LABELS[deleteTarget.type] ?? deleteTarget.type} dated ${deleteTarget.date}`,
      });
      toast.success("Transaction deleted");
      setDeleteTarget(null);
      void total;
    } catch (error) {
      const info = describeError(error);
      toast.error(`${info.title}: ${info.message}`);
    } finally {
      setDeleting(false);
    }
  }

  if (accounts.error || transactions.error) {
    return (
      <ErrorState
        message="Could not load transactions."
        onRetry={() => void transactions.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Transactions</h1>
          <p className="text-sm text-text-muted">Immutable ledger — corrections via reversal</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setDialogKind("income")}>
            <ArrowDownLeft size={14} className="text-income" /> Income
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialogKind("expense")}>
            <ArrowUpRight size={14} className="text-expense" /> Expense
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialogKind("transfer")}>
            <Repeat size={14} className="text-transfer" /> Transfer
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialogKind("refund")}>
            <Undo2 size={14} className="text-income" /> Refund
          </Button>
        </div>
      </div>

      <Card className="!p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select aria-label="Filter by type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            {(["income", "expense", "transfer", "refund"] as TransactionType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? " (archived)" : ""}
              </option>
            ))}
          </Select>
          <Input aria-label="Search" placeholder="Search notes, categories, accounts…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </Card>

      <Card>
        {transactions.isLoading ? (
          <SkeletonLines rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No transactions found"
            description={
              (transactions.data?.length ?? 0) === 0
                ? "Record your first income or expense using the buttons above."
                : "No entries match the current filters."
            }
          />
        ) : (
          <ul className="divide-y divide-border-subtle">
            {filtered.map((tx) => {
              const total = tx.lines.reduce((s, l) => s + (l.effect === 1 ? l.amountMinor : -l.amountMinor), 0);
              const accountsIn = [...new Set(tx.lines.map((l) => accountName(l.accountId)))].join(" → ");
              return (
                <li key={tx.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TYPE_TONES[tx.type] ?? "neutral"}>{TYPE_LABELS[tx.type] ?? tx.type}</Badge>
                      <span className="truncate text-sm font-medium text-text-primary">
                        {tx.note || categoryName(tx.categoryId) || TYPE_LABELS[tx.type]}
                      </span>
                      {tx.type === "reversal" && tx.reversalOf && (
                        <span className="text-[11px] text-text-muted">of {tx.reversalOf.slice(0, 12)}…</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {tx.date} · {accountsIn}
                      {tx.categoryId && tx.type !== "transfer" ? ` · ${categoryName(tx.categoryId)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Amount
                      minor={Math.abs(total)}
                      currency={tx.currency}
                      signed={tx.classification.incomeMinor > 0 || tx.classification.refundMinor > 0}
                      className={TYPE_COLORS[tx.type]}
                    />
                    {tx.type !== "reversal" && (
                      <>
                        <Button size="sm" variant="ghost" title="Edit this transaction" onClick={() => setEditTarget(tx)}>
                          <Pencil size={14} />
                        </Button>
                        <Button size="sm" variant="ghost" title="Delete this transaction" onClick={() => setDeleteTarget(tx)}>
                          <Trash2 size={14} className="text-danger" />
                        </Button>
                        <Button size="sm" variant="ghost" title="Reverse this transaction" onClick={() => setReversalTarget(tx)}>
                          <Undo2 size={14} />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {dialogKind && (
        <TransactionDialog
          open
          onClose={() => setDialogKind(null)}
          kind={dialogKind}
          accounts={accounts.data ?? []}
          categories={categories.data ?? []}
        />
      )}

      {editTarget && (
        <EditTransactionDialog
          tx={editTarget}
          accounts={accounts.data ?? []}
          categories={categories.data ?? []}
          onClose={() => setEditTarget(null)}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title="Delete this transaction?"
        message={
          deleteTarget
            ? `${TYPE_LABELS[deleteTarget.type] ?? deleteTarget.type} dated ${deleteTarget.date} will be permanently removed from the ledger. The deletion is recorded in the audit log.`
            : ""
        }
        confirmLabel="Delete entry"
      />

      <Modal
        open={!!reversalTarget}
        onClose={() => setReversalTarget(null)}
        title="Reverse this transaction?"
        description="The original stays in history unchanged; a mirrored reversal entry is posted."
      >
        {reversalTarget && (
          <div className="space-y-3">
            <p className="text-sm text-text-secondary">
              {TYPE_LABELS[reversalTarget.type] ?? reversalTarget.type} from {reversalTarget.date} ·{" "}
              <Amount
                minor={Math.abs(reversalTarget.lines.reduce((s, l) => s + (l.effect === 1 ? l.amountMinor : -l.amountMinor), 0))}
                currency={reversalTarget.currency}
              />
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReversalTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={reversing} onClick={() => void confirmReversal()}>
                Post reversal
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
