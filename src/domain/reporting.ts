/**
 * Reporting aggregation — pure functions over the ledger.
 * Monthly bucketing respects local calendar months via the YYYY-MM-DD date.
 */

import type { LedgerTransaction } from "@/types";
import { summarizeCashFlow } from "./accounting";
import { minorToMajorString } from "./money";

/** "2026-01-29" -> "2026-01". */
export function monthKey(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid transaction date: ${date}`);
  return date.slice(0, 7);
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-01" -> "Jan 2026". */
export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return key;
  return `${MONTH_LABELS[month - 1]} ${year}`;
}

/** The last n month keys ending with the month of `now` (oldest first). */
export function lastNMonths(n: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  const cursor = new Date(now.getFullYear(), now.getMonth(), 1);
  for (let i = 0; i < n; i++) {
    keys.unshift(`${cursor.getFullYear()}-${`${cursor.getMonth() + 1}`.padStart(2, "0")}`);
    cursor.setMonth(cursor.getMonth() - 1);
  }
  return keys;
}

export interface MonthTotals {
  month: string;
  label: string;
  incomeMinor: number;
  expenseMinor: number;
  netCashFlowMinor: number;
  transactionCount: number;
}

/** Income/expense/net per month for the given month keys (oldest first). */
export function summarizeByMonth(transactions: LedgerTransaction[], months: string[]): MonthTotals[] {
  const byMonth = new Map<string, LedgerTransaction[]>();
  for (const tx of transactions) {
    const key = monthKey(tx.date);
    const list = byMonth.get(key);
    if (list) list.push(tx);
    else byMonth.set(key, [tx]);
  }
  return months.map((month) => {
    const flow = summarizeCashFlow(byMonth.get(month) ?? []);
    return {
      month,
      label: monthLabel(month),
      incomeMinor: flow.totalIncomeMinor,
      expenseMinor: flow.netExpenseMinor,
      netCashFlowMinor: flow.netCashFlowMinor,
      transactionCount: flow.transactionCount,
    };
  });
}

export function filterTransactionsInMonth(transactions: LedgerTransaction[], month: string): LedgerTransaction[] {
  return transactions.filter((tx) => monthKey(tx.date) === month);
}

/** Current month key in the user's local timezone. */
export function currentMonthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Export helpers (client-side data export; no server required)
// ---------------------------------------------------------------------------

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export interface CsvOptions {
  categoryName?: (categoryId: string | undefined) => string;
  accountName?: (accountId: string) => string;
}

/** Deterministic CSV of a transaction set (major-unit amounts). */
export function transactionsToCsv(transactions: LedgerTransaction[], options: CsvOptions = {}): string {
  const header = ["date", "type", "category", "note", "amount_major", "currency"];
  const rows = transactions.map((tx) => {
    const total = tx.lines.reduce((sum, l) => sum + (l.effect === 1 ? l.amountMinor : -l.amountMinor), 0);
    return [
      tx.date,
      tx.type,
      options.categoryName?.(tx.categoryId) ?? tx.categoryId ?? "",
      tx.note ?? "",
      minorToMajorString(Math.abs(total), tx.currency),
      tx.currency,
    ]
      .map((cell) => csvEscape(String(cell)))
      .join(",");
  });
  return [header.join(","), ...rows].join("\n");
}

/** Triggers a client-side file download (browser-native, no server). */
export function downloadTextFile(filename: string, content: string, mime = "text/csv;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
