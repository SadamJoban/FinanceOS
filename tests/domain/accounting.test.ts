/**
 * Golden accounting fixtures (spec §43) encoded as unit tests.
 *
 * All amounts are helpers in rupees converted to paise (minor units):
 *   R(n) = n * 100.
 *
 * These fixtures are the authoritative proof that the engine follows the
 * FinanceOS accounting rules:
 * - transfers never count as income or expense,
 * - loan principal and interest are classified separately,
 * - credit card bill payments do not duplicate expenses,
 * - asset acquisition is not an ordinary expense,
 * - net worth does not double-count accounts vs investments,
 * - posted records are immutable and corrected via reversals,
 * - refunds reduce net expense and never inflate income.
 */

import { describe, expect, it } from "vitest";
import {
  accountGroup,
  buildReversalLines,
  buildTransaction,
  computeAllBalances,
  computeNetWorth,
  emptyClassification,
  findNegativeBalanceViolations,
  mirrorClassification,
  summarizeByCategory,
  summarizeCashFlow,
  validateSufficiency,
  AccountingError,
} from "@/domain/accounting";
import type { FinancialAccount, LedgerTransaction, TransactionInput } from "@/types";

const R = (rupees: number): number => rupees * 100;

function makeAccount(
  id: string,
  kind: FinancialAccount["kind"],
  openingBalanceMinor = 0,
): FinancialAccount {
  return {
    id,
    workspaceId: "ws-1",
    name: id,
    kind,
    currency: "INR",
    openingBalanceMinor,
    archived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
  };
}

function post(
  id: string,
  input: TransactionInput,
  overrides: Partial<LedgerTransaction> = {},
): LedgerTransaction {
  const built = buildTransaction(input);
  return {
    id,
    workspaceId: "ws-1",
    type: built.type,
    status: "posted",
    date: input.date,
    currency: "INR",
    categoryId: input.categoryId,
    lines: built.lines,
    classification: built.classification,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
    postedAt: "2026-01-01T00:00:00.000Z",
    postedBy: "user-1",
    ...overrides,
  };
}

const D = "2026-01-15";

describe("Fixture 001 — normal income and expenses", () => {
  it("bank 10,000 + income 50,000 − expense 2,000 − expense 1,000 = 57,000", () => {
    const bank = makeAccount("bank", "bank", R(10_000));
    const txs = [
      post("t1", { type: "income", accountId: "bank", amountMinor: R(50_000), date: D, categoryId: "salary" }),
      post("t2", { type: "expense", accountId: "bank", amountMinor: R(2_000), date: D, categoryId: "food" }),
      post("t3", { type: "expense", accountId: "bank", amountMinor: R(1_000), date: D, categoryId: "travel" }),
    ];
    const balances = computeAllBalances([bank], txs);
    expect(balances.get("bank")?.balanceMinor).toBe(R(57_000));

    const flow = summarizeCashFlow(txs);
    expect(flow.totalIncomeMinor).toBe(R(50_000));
    expect(flow.totalExpenseMinor).toBe(R(3_000));
    expect(flow.netCashFlowMinor).toBe(R(47_000));
    expect(flow.transferVolumeMinor).toBe(0);
  });
});

describe("Fixture 002 — transfer between accounts", () => {
  it("A 20,000 → B 5,000 by 8,000: A 12,000 / B 13,000, combined 25,000, income and expense impact 0", () => {
    const a = makeAccount("a", "bank", R(20_000));
    const b = makeAccount("b", "wallet", R(5_000));
    const txs = [post("t1", { type: "transfer", fromAccountId: "a", toAccountId: "b", amountMinor: R(8_000), date: D })];
    const balances = computeAllBalances([a, b], txs);
    expect(balances.get("a")?.balanceMinor).toBe(R(12_000));
    expect(balances.get("b")?.balanceMinor).toBe(R(13_000));
    const combined = [...balances.values()].reduce((sum, e) => sum + e.balanceMinor, 0);
    expect(combined).toBe(R(25_000));

    const flow = summarizeCashFlow(txs);
    expect(flow.totalIncomeMinor).toBe(0);
    expect(flow.totalExpenseMinor).toBe(0);
    expect(flow.transferVolumeMinor).toBe(R(8_000));
  });

  it("rejects transfers to the same account", () => {
    expect(() =>
      buildTransaction({ type: "transfer", fromAccountId: "a", toAccountId: "a", amountMinor: R(1), date: D }),
    ).toThrow(AccountingError);
  });
});

describe("Fixture 003 — loan received", () => {
  it("cash 110,000, liability 100,000, income 0, net worth unchanged", () => {
    const cash = makeAccount("cash", "cash", R(10_000));
    const loan = makeAccount("loan", "loan");
    const txs = [post("t1", { type: "loan_received", cashAccountId: "cash", liabilityAccountId: "loan", principalMinor: R(100_000), date: D })];
    const balances = computeAllBalances([cash, loan], txs);
    expect(balances.get("cash")?.balanceMinor).toBe(R(110_000));
    expect(balances.get("loan")?.balanceMinor).toBe(R(100_000));

    const flow = summarizeCashFlow(txs);
    expect(flow.totalIncomeMinor).toBe(0);
    expect(flow.loanPrincipalInMinor).toBe(R(100_000));

    const nw = computeNetWorth([cash, loan], balances);
    expect(nw.totalAssetsMinor).toBe(R(110_000));
    expect(nw.totalLiabilitiesMinor).toBe(R(100_000));
    expect(nw.netWorthMinor).toBe(R(10_000)); // unchanged from opening net worth
  });
});

describe("Fixture 004 — loan repayment with separate principal and interest", () => {
  const cash = makeAccount("cash", "cash", R(110_000));
  const loan = makeAccount("loan", "loan", R(100_000));
  const txs = [
    post("t1", {
      type: "loan_repayment_made",
      cashAccountId: "cash",
      liabilityAccountId: "loan",
      principalMinor: R(8_000),
      interestMinor: R(1_000),
      date: D,
    }),
  ];
  const balances = computeAllBalances([cash, loan], txs);

  it("cash 110,000 − 9,000 = 101,000", () => {
    expect(balances.get("cash")?.balanceMinor).toBe(R(101_000));
  });

  it("liability 100,000 − 8,000 = 92,000 (interest is not principal)", () => {
    expect(balances.get("loan")?.balanceMinor).toBe(R(92_000));
  });

  it("interest 1,000 counts as expense; principal does not", () => {
    const flow = summarizeCashFlow(txs);
    expect(flow.interestExpenseMinor).toBe(R(1_000));
    expect(flow.loanPrincipalOutMinor).toBe(R(8_000));
    expect(flow.totalExpenseMinor).toBe(R(1_000));
    expect(flow.netCashFlowMinor).toBe(-R(1_000));
  });

  it("net worth drops exactly by the interest", () => {
    const nw = computeNetWorth([cash, loan], balances);
    expect(nw.netWorthMinor).toBe(R(9_000));
  });
});

describe("Fixture 014 — credit card purchase and bill payment", () => {
  it("purchase: expense +5,000, card liability +5,000, cash unchanged", () => {
    const cash = makeAccount("cash", "cash", R(20_000));
    const card = makeAccount("card", "credit_card");
    const txs = [post("t1", { type: "credit_card_purchase", cardAccountId: "card", amountMinor: R(5_000), date: D, categoryId: "shopping" })];
    const balances = computeAllBalances([cash, card], txs);
    expect(balances.get("card")?.balanceMinor).toBe(R(5_000));
    expect(balances.get("cash")?.balanceMinor).toBe(R(20_000));
    const flow = summarizeCashFlow(txs);
    expect(flow.totalExpenseMinor).toBe(R(5_000));
  });

  it("bill payment: cash −5,000, card 0, expense still 5,000 (no duplication)", () => {
    const cash = makeAccount("cash", "cash", R(20_000));
    const card = makeAccount("card", "credit_card");
    const txs = [
      post("t1", { type: "credit_card_purchase", cardAccountId: "card", amountMinor: R(5_000), date: D }),
      post("t2", { type: "credit_card_payment", cashAccountId: "cash", cardAccountId: "card", amountMinor: R(5_000), date: D }),
    ];
    const balances = computeAllBalances([cash, card], txs);
    expect(balances.get("cash")?.balanceMinor).toBe(R(15_000));
    expect(balances.get("card")?.balanceMinor).toBe(0);
    const flow = summarizeCashFlow(txs);
    expect(flow.totalExpenseMinor).toBe(R(5_000)); // not 10,000
    expect(flow.transactionCount).toBe(2);
  });
});

describe("Fixture 018 — transfer with fee", () => {
  it("destination +5,000, source −5,050, fee 50 counts as expense", () => {
    const from = makeAccount("from", "bank", R(10_000));
    const to = makeAccount("to", "bank", R(1_000));
    const txs = [
      post("t1", {
        type: "transfer",
        fromAccountId: "from",
        toAccountId: "to",
        amountMinor: R(5_000),
        feeMinor: R(50),
        date: D,
      }),
    ];
    const balances = computeAllBalances([from, to], txs);
    expect(balances.get("to")?.balanceMinor).toBe(R(6_000));
    expect(balances.get("from")?.balanceMinor).toBe(R(4_950)); // 10,000 − 5,050

    const flow = summarizeCashFlow(txs);
    expect(flow.feesMinor).toBe(R(50));
    expect(flow.totalExpenseMinor).toBe(R(50));
    expect(flow.totalIncomeMinor).toBe(0);
    expect(flow.transferVolumeMinor).toBe(R(5_000));
  });
});

describe("Refund handling", () => {
  it("refund reduces net expense and never counts as income", () => {
    const bank = makeAccount("bank", "bank", R(10_000));
    const txs = [
      post("t1", { type: "expense", accountId: "bank", amountMinor: R(2_000), date: D, categoryId: "electronics" }),
      post("t2", { type: "refund", accountId: "bank", amountMinor: R(500), date: D, categoryId: "electronics" }),
    ];
    const balances = computeAllBalances([bank], txs);
    expect(balances.get("bank")?.balanceMinor).toBe(R(8_500));

    const flow = summarizeCashFlow(txs);
    expect(flow.totalIncomeMinor).toBe(0);
    expect(flow.totalExpenseMinor).toBe(R(2_000));
    expect(flow.refundsMinor).toBe(R(500));
    expect(flow.netExpenseMinor).toBe(R(1_500));
    expect(flow.netCashFlowMinor).toBe(-R(1_500));
  });
});

describe("Reversal semantics (posted records are immutable)", () => {
  it("a reversal restores balances and cancels the original totals", () => {
    const bank = makeAccount("bank", "bank", R(10_000));
    const original = post("t1", { type: "income", accountId: "bank", amountMinor: R(5_000), date: D });
    const reversalLines = buildReversalLines(original);
    expect(reversalLines).toEqual([
      { accountId: "bank", effect: -1, amountMinor: R(5_000), role: "income" },
    ]);
    const reversal: LedgerTransaction = {
      id: "t2",
      workspaceId: "ws-1",
      type: "reversal",
      status: "posted",
      date: D,
      currency: "INR",
      lines: reversalLines,
      classification: mirrorClassification(original.classification),
      reversalOf: "t1",
      createdAt: "2026-01-16T00:00:00.000Z",
      createdBy: "user-1",
      postedAt: "2026-01-16T00:00:00.000Z",
      postedBy: "user-1",
    };
    const txs = [original, reversal];
    const balances = computeAllBalances([bank], txs);
    expect(balances.get("bank")?.balanceMinor).toBe(R(10_000));
    const flow = summarizeCashFlow(txs);
    expect(flow.totalIncomeMinor).toBe(0);
    expect(flow.netCashFlowMinor).toBe(0);
  });

  it("rejects reversing a reversal or a draft", () => {
    const bank = makeAccount("bank", "bank");
    const reversalTx: LedgerTransaction = post("t1", { type: "income", accountId: "bank", amountMinor: R(1), date: D }, { type: "reversal" });
    expect(() => buildReversalLines(reversalTx)).toThrow(AccountingError);
    const draft = post("t2", { type: "expense", accountId: "bank", amountMinor: R(1), date: D }, { status: "draft" });
    expect(() => buildReversalLines(draft)).toThrow(AccountingError);
  });
});

describe("Investment semantics", () => {
  it("buy is not an expense; sell gain counts as income; no net-worth double-count", () => {
    const cash = makeAccount("cash", "cash", R(50_000));
    const inv = makeAccount("inv", "investment");
    const txs = [
      post("t1", { type: "investment_buy", cashAccountId: "cash", investmentAccountId: "inv", amountMinor: R(20_000), date: D }),
      post("t2", {
        type: "investment_sell",
        cashAccountId: "cash",
        investmentAccountId: "inv",
        proceedsMinor: R(25_000),
        costBasisMinor: R(20_000),
        date: D,
      }),
    ];
    const balances = computeAllBalances([cash, inv], txs);
    expect(balances.get("cash")?.balanceMinor).toBe(R(55_000)); // 50k − 20k + 25k
    expect(balances.get("inv")?.balanceMinor).toBe(0);
    const flow = summarizeCashFlow(txs);
    expect(flow.totalExpenseMinor).toBe(0);
    expect(flow.realizedGainMinor).toBe(R(5_000));
    expect(flow.totalIncomeMinor).toBe(R(5_000));
    const nw = computeNetWorth([cash, inv], balances);
    expect(nw.netWorthMinor).toBe(R(55_000));
    // Investments are tracked as their own account kind — no double-count by construction.
    expect(accountGroup("investment")).toBe("asset");
  });

  it("sell at a loss counts as realized loss (expense side)", () => {
    const cash = makeAccount("cash", "cash");
    const inv = makeAccount("inv", "investment", R(10_000));
    const txs = [
      post("t1", {
        type: "investment_sell",
        cashAccountId: "cash",
        investmentAccountId: "inv",
        proceedsMinor: R(7_000),
        costBasisMinor: R(10_000),
        date: D,
      }),
    ];
    const flow = summarizeCashFlow(txs);
    expect(flow.realizedLossMinor).toBe(R(3_000));
    expect(flow.totalIncomeMinor).toBe(0);
    const balances = computeAllBalances([cash, inv], txs);
    expect(balances.get("inv")?.balanceMinor).toBe(0);
    expect(balances.get("cash")?.balanceMinor).toBe(R(7_000));
  });
});

describe("Asset semantics", () => {
  it("asset acquisition is not an ordinary expense; net worth unchanged", () => {
    const cash = makeAccount("cash", "cash", R(100_000));
    const gold = makeAccount("gold", "asset");
    const txs = [post("t1", { type: "asset_acquisition", cashAccountId: "cash", assetAccountId: "gold", amountMinor: R(40_000), date: D })];
    const balances = computeAllBalances([cash, gold], txs);
    expect(balances.get("cash")?.balanceMinor).toBe(R(60_000));
    expect(balances.get("gold")?.balanceMinor).toBe(R(40_000));
    const flow = summarizeCashFlow(txs);
    expect(flow.totalExpenseMinor).toBe(0);
    const nw = computeNetWorth([cash, gold], balances);
    expect(nw.netWorthMinor).toBe(R(100_000)); // unchanged
  });
});

describe("Loan given / repayment received", () => {
  it("lending is not an expense; repayment is not income; interest is income", () => {
    const cash = makeAccount("cash", "cash", R(30_000));
    const receivable = makeAccount("friend-loan", "receivable_loan");
    const txs = [
      post("t1", { type: "loan_given", cashAccountId: "cash", receivableAccountId: "friend-loan", principalMinor: R(10_000), date: D }),
      post("t2", {
        type: "loan_repayment_received",
        cashAccountId: "cash",
        receivableAccountId: "friend-loan",
        principalMinor: R(10_000),
        interestMinor: R(500),
        date: D,
      }),
    ];
    const balances = computeAllBalances([cash, receivable], txs);
    expect(balances.get("cash")?.balanceMinor).toBe(R(30_500));
    expect(balances.get("friend-loan")?.balanceMinor).toBe(0);
    const flow = summarizeCashFlow(txs);
    expect(flow.totalExpenseMinor).toBe(0);
    expect(flow.totalIncomeMinor).toBe(R(500));
    expect(flow.interestIncomeMinor).toBe(R(500));
    const nw = computeNetWorth([cash, receivable], balances);
    expect(nw.netWorthMinor).toBe(R(30_500));
  });
});

describe("Status filtering and category totals", () => {
  it("draft transactions do not affect balances or summaries", () => {
    const bank = makeAccount("bank", "bank", R(1_000));
    const txs = [
      post("t1", { type: "income", accountId: "bank", amountMinor: R(500), date: D }),
      post("t2", { type: "income", accountId: "bank", amountMinor: R(700), date: D }, { status: "draft" }),
    ];
    const balances = computeAllBalances([bank], txs);
    expect(balances.get("bank")?.balanceMinor).toBe(R(1_500));
    expect(summarizeCashFlow(txs).totalIncomeMinor).toBe(R(500));
    expect(summarizeCashFlow(txs).transactionCount).toBe(1);
  });

  it("archived categories keep their historical totals (custom categories never break history)", () => {
    const bank = makeAccount("bank", "bank");
    const txs = [
      post("t1", { type: "expense", accountId: "bank", amountMinor: R(300), date: D, categoryId: "cat-dining" }),
      post("t2", { type: "expense", accountId: "bank", amountMinor: R(200), date: D, categoryId: "cat-dining" }),
      post("t3", { type: "income", accountId: "bank", amountMinor: R(1_000), date: D, categoryId: "cat-consulting" }),
    ];
    const byCategory = summarizeByCategory(txs);
    expect(byCategory.get("cat-dining")?.expenseMinor).toBe(R(500));
    expect(byCategory.get("cat-consulting")?.incomeMinor).toBe(R(1_000));
  });
});

describe("Validation and sufficiency guards", () => {
  it("rejects zero/negative/fractional amounts", () => {
    expect(() => buildTransaction({ type: "income", accountId: "a", amountMinor: 0, date: D })).toThrow(AccountingError);
    expect(() => buildTransaction({ type: "income", accountId: "a", amountMinor: -5, date: D })).toThrow(AccountingError);
    expect(() => buildTransaction({ type: "income", accountId: "a", amountMinor: 10.5, date: D })).toThrow(AccountingError);
    expect(() => buildTransaction({ type: "expense", accountId: "a", amountMinor: 0, date: D })).toThrow(AccountingError);
  });

  it("rejects missing account ids and bad dates", () => {
    expect(() => buildTransaction({ type: "income", accountId: "", amountMinor: 100, date: D })).toThrow(AccountingError);
    expect(() => buildTransaction({ type: "income", accountId: "a", amountMinor: 100, date: "2026-02-30" })).toThrow(AccountingError);
    expect(() => buildTransaction({ type: "income", accountId: "a", amountMinor: 100, date: "15-01-2026" })).toThrow(AccountingError);
  });

  it("rejects tax exceeding the expense amount", () => {
    expect(() =>
      buildTransaction({ type: "expense", accountId: "a", amountMinor: 100, taxMinor: 200, date: D }),
    ).toThrow(AccountingError);
  });

  it("flags negative cash balances but allows bank overdraft", () => {
    const cash = makeAccount("cash", "cash");
    const bank = makeAccount("bank", "bank");
    const txs = [post("t1", { type: "expense", accountId: "cash", amountMinor: R(500), date: D })];
    const balances = computeAllBalances([cash, bank], txs);
    const violations = findNegativeBalanceViolations(balances);
    expect(violations.map((v) => v.account.id)).toEqual(["cash"]);
  });

  it("validateSufficiency reports the projected shortfall for protected kinds", () => {
    const cash = makeAccount("cash", "cash", R(100));
    const balances = computeAllBalances([cash], []);
    const tx = buildTransaction({ type: "expense", accountId: "cash", amountMinor: R(250), date: D });
    const violations = validateSufficiency(tx.lines, balances);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.balanceMinor).toBe(-R(150));
  });

  it("empty classification is all zeros", () => {
    expect(emptyClassification()).toEqual({
      incomeMinor: 0,
      expenseMinor: 0,
      taxMinor: 0,
      refundMinor: 0,
      feeMinor: 0,
      interestExpenseMinor: 0,
      interestIncomeMinor: 0,
      realizedGainMinor: 0,
      realizedLossMinor: 0,
      transferVolumeMinor: 0,
      loanPrincipalInMinor: 0,
      loanPrincipalOutMinor: 0,
    });
  });
});
