import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Scale, Wallet } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { computeAllBalances, computeNetWorth, summarizeCashFlow } from "@/domain/accounting";
import { formatMoney } from "@/domain/money";
import { currentMonthKey, filterTransactionsInMonth, lastNMonths, summarizeByMonth } from "@/domain/reporting";
import { useAccounts, useTransactions } from "@/hooks/useLiveData";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { Card, CardHeader } from "@/components/common/Card";
import { EmptyState, ErrorState, SkeletonLines } from "@/components/common/States";
import { Badge } from "@/components/common/Badge";
import { Amount, TYPE_COLORS } from "@/components/common/Amount";
import { TYPE_LABELS } from "@/lib/labels";

export function DashboardPage() {
  const { activeWorkspace } = useWorkspace();
  const accounts = useAccounts(activeWorkspace?.id ?? null);
  const transactions = useTransactions(activeWorkspace?.id ?? null, 500);
  const currency = activeWorkspace?.currency ?? "INR";

  const stats = useMemo(() => {
    if (!accounts.data || !transactions.data) return null;
    const balances = computeAllBalances(accounts.data, transactions.data);
    const netWorth = computeNetWorth(accounts.data, balances);
    const month = currentMonthKey();
    const monthTxs = filterTransactionsInMonth(transactions.data, month);
    const monthFlow = summarizeCashFlow(monthTxs);
    const trend = summarizeByMonth(transactions.data, lastNMonths(6));
    return { balances, netWorth, monthFlow, trend };
  }, [accounts.data, transactions.data]);

  if (accounts.error || transactions.error) {
    return (
      <ErrorState
        message="Could not load your financial data. This can happen if Firestore is not initialized or indexes are missing (see MANUAL_SETUP_REQUIRED.md)."
        onRetry={() => {
          void accounts.refetch();
          void transactions.refetch();
        }}
      />
    );
  }

  if (!stats) {
    return <SkeletonLines rows={6} />;
  }

  const hasAccounts = accounts.data && accounts.data.some((a) => !a.archived);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-text-primary">Dashboard</h1>
        <p className="text-sm text-text-muted">{activeWorkspace?.name}</p>
      </div>

      {/* Net worth + cash hero cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="relative overflow-hidden">
          <div className="flex items-center gap-2 text-text-muted">
            <Scale size={15} /> Net worth
          </div>
          <p className="num mt-2 text-2xl font-semibold text-text-primary">
            {formatMoney(stats.netWorth.netWorthMinor, currency)}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Assets {formatMoney(stats.netWorth.totalAssetsMinor, currency)} · Liabilities{" "}
            {formatMoney(stats.netWorth.totalLiabilitiesMinor, currency)}
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-text-muted">
            <Wallet size={15} /> Cash & bank
          </div>
          <p className="num mt-2 text-2xl font-semibold text-text-primary">
            {formatMoney(stats.netWorth.cashMinor, currency)}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {accounts.data?.filter((a) => !a.archived && ["cash", "bank", "wallet"].includes(a.kind)).length ?? 0} accounts
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-text-muted">
            <ArrowUpRight size={15} className="text-income" /> This month
          </div>
          <div className="mt-2 space-y-1 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-text-secondary">Income</span>
              <Amount minor={stats.monthFlow.totalIncomeMinor} currency={currency} className="text-income" signed />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-text-secondary">Expense</span>
              <Amount minor={-stats.monthFlow.netExpenseMinor} currency={currency} className="text-expense" />
            </div>
            <div className="flex items-center justify-between border-t border-border-subtle pt-1">
              <span className="text-text-secondary">Net</span>
              <Amount
                minor={stats.monthFlow.netCashFlowMinor}
                currency={currency}
                className={stats.monthFlow.netCashFlowMinor >= 0 ? "text-income" : "text-expense"}
                signed
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Cash-flow trend */}
      <Card>
        <CardHeader title="Income vs expense" subtitle="Last 6 months (net of refunds)" />
        {stats.trend.every((t) => t.transactionCount === 0) ? (
          <EmptyState
            title="No activity yet"
            description="Record your first income or expense to see trends here."
            action={
              <Link to="/transactions" className="rounded-sm bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-300 transition-colors hover:bg-primary-glow">
                Go to transactions
              </Link>
            }
          />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.trend} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34D399" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#34D399" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FB7185" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#FB7185" stopOpacity={0} />
                  </linearGradient>
                </defs>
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
                  contentStyle={{
                    background: "#111A15",
                    border: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(value: number | string) => formatMoney(Number(value), currency)}
                />
                <Area type="monotone" dataKey="incomeMinor" name="Income" stroke="#34D399" fill="url(#incomeFill)" strokeWidth={2} />
                <Area type="monotone" dataKey="expenseMinor" name="Expense" stroke="#FB7185" fill="url(#expenseFill)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Recent activity */}
      <Card>
        <CardHeader
          title="Recent transactions"
          actions={
            <Link to="/transactions" className="text-xs font-medium text-primary-300 hover:text-primary-400">
              View all
            </Link>
          }
        />
        {!hasAccounts ? (
          <EmptyState
            title="No accounts yet"
            description="Create your first account to start recording transactions."
            action={
              <Link to="/accounts" className="rounded-sm bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-300 transition-colors hover:bg-primary-glow">
                Go to accounts
              </Link>
            }
          />
        ) : (transactions.data?.length ?? 0) === 0 ? (
          <EmptyState
            title="No transactions yet"
            description="Your ledger is empty. Income, expenses and transfers will appear here."
          />
        ) : (
          <ul className="divide-y divide-border-subtle">
            {(transactions.data ?? []).slice(0, 8).map((tx) => {
              const total = tx.lines.reduce((s, l) => s + (l.effect === 1 ? l.amountMinor : -l.amountMinor), 0);
              return (
                <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {tx.note || TYPE_LABELS[tx.type] || tx.type}
                    </p>
                    <p className="text-xs text-text-muted">{tx.date}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone="neutral">{TYPE_LABELS[tx.type] ?? tx.type}</Badge>
                    <Amount
                      minor={Math.abs(total)}
                      currency={tx.currency}
                      signed={tx.classification.incomeMinor > 0 || tx.classification.refundMinor > 0}
                      className={TYPE_COLORS[tx.type]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
