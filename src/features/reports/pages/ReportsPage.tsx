import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { useAccounts, useCategories, useTransactions } from "@/hooks/useLiveData";
import { summarizeCashFlow, summarizeByCategory } from "@/domain/accounting";
import { formatMoney } from "@/domain/money";
import {
  currentMonthKey,
  downloadTextFile,
  filterTransactionsInMonth,
  lastNMonths,
  monthLabel,
  summarizeByMonth,
  transactionsToCsv,
} from "@/domain/reporting";
import { Card, CardHeader } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { ErrorState, SkeletonLines } from "@/components/common/States";
import { Amount } from "@/components/common/Amount";
import { useToast } from "@/components/common/Toast";
import { describeError } from "@/services/errors";

const PIE_COLORS = ["#10B981", "#60A5FA", "#A78BFA", "#FBBF24", "#FB7185", "#34D399", "#7DD3FC", "#94A3B8", "#F87171", "#6EE7B7"];

export function ReportsPage() {
  const { activeWorkspace } = useWorkspace();
  const { can } = useWorkspace();
  const accounts = useAccounts(activeWorkspace?.id ?? null);
  const categories = useCategories(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 500);
  const toast = useToast();
  const [month, setMonth] = useState(currentMonthKey());
  const currency = activeWorkspace?.currency ?? "INR";

  const monthly = useMemo(() => summarizeByMonth(transactions.data ?? [], lastNMonths(6)), [transactions.data]);

  const monthFlow = useMemo(
    () => summarizeCashFlow(filterTransactionsInMonth(transactions.data ?? [], month)),
    [transactions.data, month],
  );

  const expenseByCategory = useMemo(() => {
    const byCategory = summarizeByCategory(filterTransactionsInMonth(transactions.data ?? [], month));
    const nameOf = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
    return [...byCategory.entries()]
      .map(([id, v]) => ({ name: nameOf.get(id) ?? "Archived category", value: v.expenseMinor }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [transactions.data, categories.data, month]);

  function exportCsv() {
    if (!transactions.data?.length) {
      toast.error("No transactions to export yet");
      return;
    }
    try {
      const nameOf = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
      const csv = transactionsToCsv(transactions.data, {
        categoryName: (id) => (id ? (nameOf.get(id) ?? "Archived category") : ""),
      });
      downloadTextFile(`financeos-transactions-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      toast.success("CSV exported");
    } catch (e) {
      toast.error(describeError(e).message);
    }
  }

  if (transactions.error || accounts.error) {
    return <ErrorState message="Could not load report data." onRetry={() => void transactions.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Reports</h1>
          <p className="text-sm text-text-muted">All figures derived from your ledger</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            aria-label="Report month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentMonthKey())}
            className="h-9 rounded-sm border border-border bg-surface-hover px-3 text-sm text-text-primary"
          />
          {can("reports.export") && (
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download size={14} /> Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* Month summary strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <SummaryTile label="Income" value={monthFlow.totalIncomeMinor} tone="income" currency={currency} />
        <SummaryTile label="Expense (net)" value={monthFlow.netExpenseMinor} tone="expense" currency={currency} />
        <SummaryTile label="Refunds" value={monthFlow.refundsMinor} tone="income" currency={currency} />
        <SummaryTile label="Net cash flow" value={monthFlow.netCashFlowMinor} tone={monthFlow.netCashFlowMinor >= 0 ? "income" : "expense"} currency={currency} signed />
      </div>
      {(monthFlow.feesMinor > 0 || monthFlow.interestExpenseMinor > 0) && (
        <p className="text-xs text-text-muted">
          Includes fees {formatMoney(monthFlow.feesMinor, currency)} and interest {formatMoney(monthFlow.interestExpenseMinor, currency)}. Loan principal ({formatMoney(monthFlow.loanPrincipalOutMinor, currency)}) and transfers ({formatMoney(monthFlow.transferVolumeMinor, currency)}) are excluded from income/expense by design.
        </p>
      )}

      <Card>
        <CardHeader title="Monthly trend" subtitle="Income vs expense, last 6 months" />
        {monthly.every((m) => m.transactionCount === 0) ? (
          <SkeletonLines rows={3} />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "#7F8D84", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: "#7F8D84", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={70}
                  tickFormatter={(v: number) => formatMoney(v, currency, { withSymbol: false, locale: "en-IN" })}
                />
                <Tooltip
                  contentStyle={{ background: "#111A15", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, fontSize: 12 }}
                  formatter={(value: number | string) => formatMoney(Number(value), currency)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="incomeMinor" name="Income" fill="#34D399" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenseMinor" name="Expense" fill="#FB7185" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title={`Expense by category — ${monthLabel(month)}`} subtitle="Top categories" />
        {expenseByCategory.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">No expenses recorded for this month.</p>
        ) : (
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={expenseByCategory} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>
                    {expenseByCategory.map((entry, i) => (
                      <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="rgba(10,15,13,0.6)" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: "#111A15", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, fontSize: 12 }}
                    formatter={(value: number | string) => formatMoney(Number(value), currency)}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="space-y-2">
              {expenseByCategory.map((row, i) => (
                <li key={row.name} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-text-secondary">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    {row.name}
                  </span>
                  <Amount minor={row.value} currency={currency} className="text-text-primary" />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone,
  currency,
  signed = false,
}: {
  label: string;
  value: number;
  tone: "income" | "expense";
  currency: string;
  signed?: boolean;
}) {
  return (
    <Card className="!p-4">
      <p className="text-xs text-text-muted">{label}</p>
      <Amount
        minor={value}
        currency={currency}
        signed={signed}
        className={`mt-1 block text-lg font-semibold ${tone === "income" ? "text-income" : "text-expense"}`}
      />
    </Card>
  );
}
