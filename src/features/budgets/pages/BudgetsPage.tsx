import { useMemo, useState } from "react";
import { Plus, Target, Trash2 } from "lucide-react";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { useAuth } from "@/app/providers/AuthProvider";
import { useBudgets, useCategories, useTransactions } from "@/hooks/useLiveData";
import { formatMoney } from "@/domain/money";
import { currentMonthKey, filterTransactionsInMonth, monthLabel } from "@/domain/reporting";
import { summarizeByCategory } from "@/domain/accounting";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { EmptyState, ErrorState, SkeletonLines } from "@/components/common/States";
import { Input, Select } from "@/components/common/Input";
import { Modal } from "@/components/common/Modal";
import { deleteBudget, setBudget } from "@/repositories/budget.repo";
import { describeError } from "@/services/errors";
import { useToast } from "@/components/common/Toast";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { parseAmountToMinor } from "@/domain/money";

export function BudgetsPage() {
  const { activeWorkspace } = useWorkspace();
  const { can } = useWorkspace();
  const { user } = useAuth();
  const toast = useToast();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const budgets = useBudgets(activeWorkspace?.id ?? null);
  const categories = useCategories(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 500);
  const [month, setMonth] = useState(currentMonthKey());
  const [setOpen, setSetOpen] = useState(false);
  const currency = activeWorkspace?.currency ?? "INR";
  const canManage = can("budgets.manage");

  const monthSpend = useMemo(() => {
    if (!transactions.data) return new Map();
    const monthTxs = filterTransactionsInMonth(transactions.data, month);
    return summarizeByCategory(monthTxs);
  }, [transactions.data, month]);

  const monthBudgets = useMemo(
    () => (budgets.data ?? []).filter((b) => b.periodMonth === month && !b.archived),
    [budgets.data, month],
  );

  const totalBudget = monthBudgets.reduce((s, b) => s + b.amountMinor, 0);
  const totalSpent = monthBudgets.reduce(
    (s, b) => s + (b.categoryId ? (monthSpend.get(b.categoryId)?.expenseMinor ?? 0) : monthSpend.size > 0 ? [...monthSpend.values()].reduce((x, v) => x + v.expenseMinor, 0) : 0),
    0,
  );

  async function confirmDelete() {
    if (!deleteTarget || !user || !activeWorkspace) return;
    setDeleting(true);
    try {
      await deleteBudget({ workspaceId: activeWorkspace.id, budgetId: deleteTarget.id, actorUid: user.uid, name: deleteTarget.name });
      toast.success("Budget deleted");
      setDeleteTarget(null);
    } catch (e) {
      toast.error(describeError(e).message);
    } finally {
      setDeleting(false);
    }
  }

  if (budgets.error) {
    return <ErrorState message="Could not load budgets." onRetry={() => void budgets.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Budgets</h1>
          <p className="text-sm text-text-muted">{monthLabel(month)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            aria-label="Budget month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentMonthKey())}
            className="!w-40"
          />
          {canManage && (
            <Button size="sm" onClick={() => setSetOpen(true)}>
              <Plus size={14} /> Set budget
            </Button>
          )}
        </div>
      </div>

      {budgets.isLoading ? (
        <SkeletonLines rows={4} />
      ) : monthBudgets.length === 0 ? (
        <EmptyState
          icon={<Target size={26} />}
          title={`No budgets for ${monthLabel(month)}`}
          description="Set a monthly budget per category to track spending against limits."
          action={canManage ? <Button size="sm" onClick={() => setSetOpen(true)}>Set your first budget</Button> : undefined}
        />
      ) : (
        <>
          <Card>
            <div className="flex items-center justify-between">
              <span className="text-sm text-text-secondary">Total budget vs spent</span>
              <span className="num text-sm font-semibold text-text-primary">
                {formatMoney(totalSpent, currency)} / {formatMoney(totalBudget, currency)}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-active">
              <div
                className={`h-full rounded-full transition-all duration-300 ${totalSpent > totalBudget ? "bg-danger" : "bg-primary-500"}`}
                style={{ width: `${totalBudget === 0 ? 0 : Math.min(100, (totalSpent / totalBudget) * 100)}%` }}
              />
            </div>
          </Card>
          <Card>
            <ul className="divide-y divide-border-subtle">
              {monthBudgets.map((budget) => {
                const spent = budget.categoryId
                  ? (monthSpend.get(budget.categoryId)?.expenseMinor ?? 0)
                  : [...monthSpend.values()].reduce((s, v) => s + v.expenseMinor, 0);
                const pct = budget.amountMinor === 0 ? 0 : (spent / budget.amountMinor) * 100;
                const over = spent > budget.amountMinor;
                const categoryName = budget.categoryId
                  ? (categories.data ?? []).find((c) => c.id === budget.categoryId)?.name ?? "Archived category"
                  : "Overall";
                return (
                  <li key={budget.id} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-text-primary">{budget.name}</span>
                        {budget.categoryId && <Badge tone="neutral">{categoryName}</Badge>}
                        {over && <Badge tone="danger">Over by {formatMoney(spent - budget.amountMinor, currency)}</Badge>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="num text-sm text-text-secondary">
                          {formatMoney(spent, currency)} / {formatMoney(budget.amountMinor, currency)}
                        </span>
                        {canManage && (
                          <Button size="sm" variant="ghost" title="Delete budget" onClick={() => setDeleteTarget({ id: budget.id, name: budget.name })}>
                            <Trash2 size={14} className="text-danger" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-active">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${over ? "bg-danger" : pct > 80 ? "bg-warning" : "bg-primary-500"}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title="Delete this budget?"
        message={deleteTarget ? `"${deleteTarget.name}" will be permanently removed.` : ""}
        confirmLabel="Delete budget"
      />

      {activeWorkspace && setOpen && (
        <SetBudgetModal
          open={setOpen}
          onClose={() => setSetOpen(false)}
          workspaceId={activeWorkspace.id}
          month={month}
          currency={currency}
          categories={(categories.data ?? []).filter((c) => !c.archived)}
        />
      )}
    </div>
  );
}

function SetBudgetModal({
  open,
  onClose,
  workspaceId,
  month,
  currency,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  month: string;
  currency: string;
  categories: { id: string; name: string; kind: string }[];
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!user) return;
    if (!name.trim()) {
      setError("Please name this budget.");
      return;
    }
    let amountMinor: number;
    try {
      amountMinor = parseAmountToMinor(amount);
    } catch {
      setError("Enter a valid positive amount.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await setBudget({
        workspaceId,
        actorUid: user.uid,
        periodMonth: month,
        categoryId: categoryId || undefined,
        name: name.trim(),
        amountMinor,
      });
      toast.success("Budget saved");
      setName("");
      setAmount("");
      setCategoryId("");
      onClose();
    } catch (e) {
      const info = describeError(e);
      setError(`${info.title}: ${info.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Set budget for ${monthLabel(month)}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <Input label="Budget name" value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} placeholder="e.g. Monthly food limit" autoFocus />
        <Select label="Category (optional)" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Overall spending</option>
          {categories
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
        <Input label={`Monthly limit (${currency})`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Save budget
          </Button>
        </div>
      </form>
    </Modal>
  );
}
