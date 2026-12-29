import { describe, expect, it } from "vitest";
import {
  currentMonthKey,
  filterTransactionsInMonth,
  lastNMonths,
  monthKey,
  monthLabel,
  summarizeByMonth,
  transactionsToCsv,
} from "@/domain/reporting";
import { buildTransaction } from "@/domain/accounting";
import type { LedgerTransaction } from "@/types";

function tx(date: string, type: "income" | "expense", amountMinor: number): LedgerTransaction {
  const built = buildTransaction({
    type,
    accountId: "acc-1",
    amountMinor,
    date,
    categoryId: type === "expense" ? "cat-food" : "cat-salary",
  });
  return {
    id: `tx-${date}-${type}-${amountMinor}`,
    workspaceId: "ws-1",
    type: built.type,
    status: "posted",
    date,
    currency: "INR",
    lines: built.lines,
    classification: built.classification,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
  };
}

describe("reporting: month keys", () => {
  it("derives month keys from ISO dates", () => {
    expect(monthKey("2026-01-29")).toBe("2026-01");
    expect(monthKey("2025-12-31")).toBe("2025-12");
    expect(() => monthKey("29-01-2026")).toThrow();
  });

  it("labels months", () => {
    expect(monthLabel("2026-01")).toBe("Jan 2026");
    expect(monthLabel("2025-12")).toBe("Dec 2025");
  });

  it("computes current month key", () => {
    expect(currentMonthKey(new Date(2026, 2, 15))).toBe("2026-03");
  });

  it("lists the last N months oldest-first", () => {
    const months = lastNMonths(6, new Date(2026, 0, 15)); // Jan 2026
    expect(months).toEqual(["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
  });
});

describe("reporting: monthly summaries", () => {
  it("buckets income and expense by month; transfers excluded", () => {
    const transactions = [
      tx("2026-01-05", "income", 50_000),
      tx("2026-01-20", "expense", 12_000),
      tx("2026-02-01", "income", 30_000),
    ];
    const result = summarizeByMonth(transactions, ["2026-01", "2026-02", "2026-03"]);
    expect(result[0]).toMatchObject({ month: "2026-01", incomeMinor: 50_000, expenseMinor: 12_000, netCashFlowMinor: 38_000, transactionCount: 2 });
    expect(result[1]).toMatchObject({ month: "2026-02", incomeMinor: 30_000, expenseMinor: 0 });
    expect(result[2]).toMatchObject({ month: "2026-03", incomeMinor: 0, expenseMinor: 0, transactionCount: 0 });
  });

  it("filters transactions within a month", () => {
    const transactions = [tx("2026-01-05", "income", 100), tx("2026-02-01", "income", 200)];
    expect(filterTransactionsInMonth(transactions, "2026-01")).toHaveLength(1);
  });
});

describe("reporting: CSV export", () => {
  it("renders a deterministic CSV with major-unit amounts and escaping", () => {
    const built = buildTransaction({ type: "expense", accountId: "acc-1", amountMinor: 123_456, date: "2026-01-05", note: 'Dinner, "team"' });
    const record: LedgerTransaction = {
      id: "tx-1",
      workspaceId: "ws-1",
      type: "expense",
      status: "posted",
      date: "2026-01-05",
      currency: "INR",
      note: built.type === "expense" ? 'Dinner, "team"' : "",
      categoryId: "cat-food",
      lines: built.lines,
      classification: built.classification,
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "user-1",
    };
    const csv = transactionsToCsv([record]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("date,type,category,note,amount_major,currency");
    expect(lines[1]).toContain("1234.56");
    expect(lines[1]).toContain('"Dinner, ""team"""');
    expect(lines[1]).toContain("2026-01-05");
  });
});
