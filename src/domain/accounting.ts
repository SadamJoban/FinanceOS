/**
 * FinanceOS accounting engine.
 *
 * Pure, deterministic functions with NO Firebase/UI dependencies:
 * - builds validated movement lines per transaction type,
 * - derives account balances from posted transactions (+ opening balances),
 * - summarizes cash flow (transfers/loan principal/CC payments are never
 *   income or expense), category totals, and net worth,
 * - builds reversal transactions (posted records are never edited/deleted).
 *
 * All amounts are integer minor units.
 */

import type {
  AccountBalance,
  AccountGroup,
  AccountKind,
  FinancialAccount,
  LedgerTransaction,
  MovementLine,
  NetWorthSummary,
  CashFlowSummary,
  CategoryTotals,
  TransactionClassification,
  TransactionInput,
  TransactionType,
} from "@/types";
import { assertSafeAmount } from "./money";

export class AccountingError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "INVALID_AMOUNT"
      | "AMOUNT_TOO_LARGE"
      | "MISSING_ACCOUNT"
      | "SAME_ACCOUNT_TRANSFER"
      | "TAX_EXCEEDS_AMOUNT"
      | "INSUFFICIENT_FUNDS"
      | "NEGATIVE_BALANCE"
      | "CANNOT_REVERSE"
      | "INVALID_DATE",
  ) {
    super(message);
    this.name = "AccountingError";
  }
}

/** Hard ceiling for a single monetary value in minor units. */
const MAX_MONEY_MINOR = 9_000_000_000_000;

function assertPositive(amount: number, what: string): void {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new AccountingError(`${what} must be an integer amount in minor units`, "INVALID_AMOUNT");
  }
  if (amount <= 0) {
    throw new AccountingError(`${what} must be greater than zero`, "INVALID_AMOUNT");
  }
  if (amount > MAX_MONEY_MINOR) {
    throw new AccountingError(`${what} exceeds the supported maximum`, "AMOUNT_TOO_LARGE");
  }
}

function assertNonNegative(amount: number, what: string): void {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new AccountingError(`${what} must be an integer amount in minor units`, "INVALID_AMOUNT");
  }
  if (amount < 0) {
    throw new AccountingError(`${what} must not be negative`, "INVALID_AMOUNT");
  }
  if (amount > MAX_MONEY_MINOR) {
    throw new AccountingError(`${what} exceeds the supported maximum`, "AMOUNT_TOO_LARGE");
  }
}

function requireAccount(id: string | undefined, what: string): string {
  if (!id || typeof id !== "string" || id.trim() === "") {
    throw new AccountingError(`${what} is required`, "MISSING_ACCOUNT");
  }
  return id;
}

/** Validates a local YYYY-MM-DD date string (timezone-independent). */
export function assertValidDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AccountingError(`Date must be YYYY-MM-DD, got "${date}"`, "INVALID_DATE");
  }
  const [y, m, d] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (
    utc.getUTCFullYear() !== y ||
    utc.getUTCMonth() !== m - 1 ||
    utc.getUTCDate() !== d
  ) {
    throw new AccountingError(`Date is not a real calendar date: "${date}"`, "INVALID_DATE");
  }
}

export function emptyClassification(): TransactionClassification {
  return {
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
  };
}

export interface BuiltTransaction {
  type: TransactionType;
  lines: MovementLine[];
  classification: TransactionClassification;
}

/**
 * Deterministically builds movement lines + classification for a validated
 * transaction input. Throws AccountingError on any invalid input.
 */
export function buildTransaction(input: TransactionInput): BuiltTransaction {
  assertValidDate(input.date);
  switch (input.type) {
    case "opening_balance": {
      const accountId = requireAccount(input.accountId, "Account");
      assertPositive(input.amountMinor, "Opening balance");
      return {
        type: input.type,
        lines: [{ accountId, effect: 1, amountMinor: input.amountMinor, role: "opening" }],
        classification: emptyClassification(),
      };
    }

    case "income": {
      const accountId = requireAccount(input.accountId, "Deposit account");
      assertPositive(input.amountMinor, "Income amount");
      return {
        type: input.type,
        lines: [{ accountId, effect: 1, amountMinor: input.amountMinor, role: "income" }],
        classification: { ...emptyClassification(), incomeMinor: input.amountMinor },
      };
    }

    case "expense": {
      const accountId = requireAccount(input.accountId, "Payment account");
      assertPositive(input.amountMinor, "Expense amount");
      const taxMinor = input.taxMinor ?? 0;
      assertNonNegative(taxMinor, "Tax amount");
      if (taxMinor > input.amountMinor) {
        throw new AccountingError("Tax cannot exceed the expense amount", "TAX_EXCEEDS_AMOUNT");
      }
      return {
        type: input.type,
        lines: [{ accountId, effect: -1, amountMinor: input.amountMinor, role: "expense" }],
        classification: { ...emptyClassification(), expenseMinor: input.amountMinor, taxMinor },
      };
    }

    case "transfer": {
      const fromAccountId = requireAccount(input.fromAccountId, "Source account");
      const toAccountId = requireAccount(input.toAccountId, "Destination account");
      if (fromAccountId === toAccountId) {
        throw new AccountingError(
          "Source and destination accounts must differ",
          "SAME_ACCOUNT_TRANSFER",
        );
      }
      assertPositive(input.amountMinor, "Transfer amount");
      const feeMinor = input.feeMinor ?? 0;
      assertNonNegative(feeMinor, "Transfer fee");
      const lines: MovementLine[] = [
        { accountId: fromAccountId, effect: -1, amountMinor: input.amountMinor, role: "transfer" },
        { accountId: toAccountId, effect: 1, amountMinor: input.amountMinor, role: "transfer" },
      ];
      if (feeMinor > 0) {
        lines.push({ accountId: fromAccountId, effect: -1, amountMinor: feeMinor, role: "fee" });
      }
      return {
        type: input.type,
        lines,
        classification: { ...emptyClassification(), transferVolumeMinor: input.amountMinor, feeMinor },
      };
    }

    case "refund": {
      const accountId = requireAccount(input.accountId, "Refund account");
      assertPositive(input.amountMinor, "Refund amount");
      return {
        type: input.type,
        lines: [{ accountId, effect: 1, amountMinor: input.amountMinor, role: "refund" }],
        classification: { ...emptyClassification(), refundMinor: input.amountMinor },
      };
    }

    case "loan_received": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const liabilityAccountId = requireAccount(input.liabilityAccountId, "Loan liability account");
      assertPositive(input.principalMinor, "Loan principal");
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: 1, amountMinor: input.principalMinor, role: "loan_principal_in" },
          { accountId: liabilityAccountId, effect: 1, amountMinor: input.principalMinor, role: "liability" },
        ],
        classification: { ...emptyClassification(), loanPrincipalInMinor: input.principalMinor },
      };
    }

    case "loan_given": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const receivableAccountId = requireAccount(input.receivableAccountId, "Loan receivable account");
      assertPositive(input.principalMinor, "Loan principal");
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: -1, amountMinor: input.principalMinor, role: "receivable_out" },
          { accountId: receivableAccountId, effect: 1, amountMinor: input.principalMinor, role: "receivable" },
        ],
        classification: emptyClassification(),
      };
    }

    case "loan_repayment_made": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const liabilityAccountId = requireAccount(input.liabilityAccountId, "Loan liability account");
      assertPositive(input.principalMinor, "Principal portion");
      const interestMinor = input.interestMinor ?? 0;
      assertNonNegative(interestMinor, "Interest portion");
      const lines: MovementLine[] = [
        { accountId: cashAccountId, effect: -1, amountMinor: input.principalMinor, role: "loan_principal_out" },
        { accountId: liabilityAccountId, effect: -1, amountMinor: input.principalMinor, role: "liability" },
      ];
      if (interestMinor > 0) {
        lines.push({ accountId: cashAccountId, effect: -1, amountMinor: interestMinor, role: "interest_expense" });
      }
      return {
        type: input.type,
        lines,
        classification: {
          ...emptyClassification(),
          loanPrincipalOutMinor: input.principalMinor,
          interestExpenseMinor: interestMinor,
        },
      };
    }

    case "loan_repayment_received": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const receivableAccountId = requireAccount(input.receivableAccountId, "Loan receivable account");
      assertPositive(input.principalMinor, "Principal portion");
      const interestMinor = input.interestMinor ?? 0;
      assertNonNegative(interestMinor, "Interest portion");
      const lines: MovementLine[] = [
        { accountId: cashAccountId, effect: 1, amountMinor: input.principalMinor, role: "receivable_in" },
        { accountId: receivableAccountId, effect: -1, amountMinor: input.principalMinor, role: "receivable" },
      ];
      if (interestMinor > 0) {
        lines.push({ accountId: cashAccountId, effect: 1, amountMinor: interestMinor, role: "interest_income" });
      }
      return {
        type: input.type,
        lines,
        classification: { ...emptyClassification(), interestIncomeMinor: interestMinor },
      };
    }

    case "credit_card_purchase": {
      const cardAccountId = requireAccount(input.cardAccountId, "Credit card account");
      assertPositive(input.amountMinor, "Purchase amount");
      return {
        type: input.type,
        lines: [{ accountId: cardAccountId, effect: 1, amountMinor: input.amountMinor, role: "liability" }],
        classification: { ...emptyClassification(), expenseMinor: input.amountMinor },
      };
    }

    case "credit_card_payment": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const cardAccountId = requireAccount(input.cardAccountId, "Credit card account");
      assertPositive(input.amountMinor, "Payment amount");
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: -1, amountMinor: input.amountMinor, role: "liability_payment" },
          { accountId: cardAccountId, effect: -1, amountMinor: input.amountMinor, role: "liability" },
        ],
        // Bill payment is NOT an expense — the purchase already recorded it.
        classification: emptyClassification(),
      };
    }

    case "investment_buy": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const investmentAccountId = requireAccount(input.investmentAccountId, "Investment account");
      assertPositive(input.amountMinor, "Investment amount");
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: -1, amountMinor: input.amountMinor, role: "investment" },
          { accountId: investmentAccountId, effect: 1, amountMinor: input.amountMinor, role: "investment" },
        ],
        classification: emptyClassification(),
      };
    }

    case "investment_sell": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const investmentAccountId = requireAccount(input.investmentAccountId, "Investment account");
      assertPositive(input.proceedsMinor, "Sale proceeds");
      assertNonNegative(input.costBasisMinor, "Cost basis");
      const gain = input.proceedsMinor - input.costBasisMinor;
      const classification = emptyClassification();
      if (gain > 0) classification.realizedGainMinor = gain;
      if (gain < 0) classification.realizedLossMinor = -gain;
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: 1, amountMinor: input.proceedsMinor, role: "investment" },
          { accountId: investmentAccountId, effect: -1, amountMinor: input.costBasisMinor, role: "investment" },
        ],
        classification,
      };
    }

    case "asset_acquisition": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const assetAccountId = requireAccount(input.assetAccountId, "Asset account");
      assertPositive(input.amountMinor, "Acquisition amount");
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: -1, amountMinor: input.amountMinor, role: "asset" },
          { accountId: assetAccountId, effect: 1, amountMinor: input.amountMinor, role: "asset" },
        ],
        classification: emptyClassification(),
      };
    }

    case "asset_disposal": {
      const cashAccountId = requireAccount(input.cashAccountId, "Cash account");
      const assetAccountId = requireAccount(input.assetAccountId, "Asset account");
      assertPositive(input.proceedsMinor, "Sale proceeds");
      assertNonNegative(input.bookValueMinor, "Book value");
      const gain = input.proceedsMinor - input.bookValueMinor;
      const classification = emptyClassification();
      if (gain > 0) classification.realizedGainMinor = gain;
      if (gain < 0) classification.realizedLossMinor = -gain;
      return {
        type: input.type,
        lines: [
          { accountId: cashAccountId, effect: 1, amountMinor: input.proceedsMinor, role: "asset" },
          { accountId: assetAccountId, effect: -1, amountMinor: input.bookValueMinor, role: "asset" },
        ],
        classification,
      };
    }

    default: {
      // Exhaustiveness guard — TypeScript errors here if a new input type is
      // added to the union without an implementation above.
      const exhaustive: never = input;
      throw new AccountingError(
        `Unsupported transaction type: ${JSON.stringify(exhaustive)}`,
        "INVALID_AMOUNT",
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Reversals (posted records are immutable; corrections are mirrored entries)
// ---------------------------------------------------------------------------

export function buildReversalLines(original: LedgerTransaction): MovementLine[] {
  if (original.type === "reversal") {
    throw new AccountingError("A reversal cannot be reversed", "CANNOT_REVERSE");
  }
  if (original.status !== "posted") {
    throw new AccountingError(
      `Only posted transactions can be reversed (status: ${original.status})`,
      "CANNOT_REVERSE",
    );
  }
  return original.lines.map((line) => ({
    accountId: line.accountId,
    effect: line.effect === 1 ? -1 : 1,
    amountMinor: line.amountMinor,
    role: line.role,
  }));
}

/** Mirrors a classification with all components negated. */
export function mirrorClassification(c: TransactionClassification): TransactionClassification {
  return {
    incomeMinor: -c.incomeMinor,
    expenseMinor: -c.expenseMinor,
    taxMinor: -c.taxMinor,
    refundMinor: -c.refundMinor,
    feeMinor: -c.feeMinor,
    interestExpenseMinor: -c.interestExpenseMinor,
    interestIncomeMinor: -c.interestIncomeMinor,
    realizedGainMinor: -c.realizedGainMinor,
    realizedLossMinor: -c.realizedLossMinor,
    transferVolumeMinor: -c.transferVolumeMinor,
    loanPrincipalInMinor: -c.loanPrincipalInMinor,
    loanPrincipalOutMinor: -c.loanPrincipalOutMinor,
  };
}

// ---------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------

export function isPosted(tx: Pick<LedgerTransaction, "status">): boolean {
  return tx.status === "posted";
}

/**
 * Computes balances for every account from opening balances + posted lines.
 * Opening balance for liability-kind accounts means outstanding amount.
 */
export function computeAllBalances(
  accounts: FinancialAccount[],
  transactions: LedgerTransaction[],
): Map<string, AccountBalance> {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const result = new Map<string, AccountBalance>();
  for (const account of accounts) {
    result.set(account.id, { account, balanceMinor: account.openingBalanceMinor, netMovementMinor: 0 });
  }
  for (const tx of transactions) {
    if (!isPosted(tx)) continue;
    for (const line of tx.lines) {
      const entry = result.get(line.accountId);
      if (!entry) continue; // line referencing unknown account (deleted/archived elsewhere) — ignored here
      entry.balanceMinor += line.effect * line.amountMinor;
      entry.netMovementMinor += line.effect * line.amountMinor;
    }
  }
  // Guard against unknown account ids leaking into results.
  for (const id of [...result.keys()]) {
    if (!byId.has(id)) result.delete(id);
  }
  return result;
}

export function computeAccountBalance(
  account: FinancialAccount,
  transactions: LedgerTransaction[],
): AccountBalance {
  const map = computeAllBalances([account], transactions);
  const entry = map.get(account.id);
  if (!entry) throw new AccountingError("Balance computation failed", "MISSING_ACCOUNT");
  return entry;
}

// ---------------------------------------------------------------------------
// Account kind grouping / net worth
// ---------------------------------------------------------------------------

export function accountGroup(kind: AccountKind): AccountGroup {
  switch (kind) {
    case "cash":
    case "bank":
    case "wallet":
      return "cash";
    case "credit_card":
    case "loan":
    case "liability":
      return "liability";
    case "receivable_loan":
    case "investment":
    case "asset":
      return "asset";
    default: {
      const exhaustive: never = kind;
      throw new AccountingError(`Unknown account kind: ${exhaustive}`, "MISSING_ACCOUNT");
    }
  }
}

const NEGATIVE_BALANCE_KINDS: ReadonlySet<AccountKind> = new Set([
  "cash",
  "wallet",
  "credit_card",
  "loan",
  "liability",
  "receivable_loan",
  "investment",
  "asset",
]);

/**
 * Returns violations where a balance went negative for kinds that must never
 * be negative (cash/wallet, liabilities, receivables, investments, assets).
 * Bank accounts may go negative (overdraft) and are not flagged.
 */
export function findNegativeBalanceViolations(balances: Map<string, AccountBalance>): AccountBalance[] {
  const violations: AccountBalance[] = [];
  for (const entry of balances.values()) {
    if (entry.balanceMinor < 0 && NEGATIVE_BALANCE_KINDS.has(entry.account.kind)) {
      violations.push(entry);
    }
  }
  return violations;
}

export function computeNetWorth(
  accounts: FinancialAccount[],
  balances: Map<string, AccountBalance>,
): NetWorthSummary {
  const summary: NetWorthSummary = {
    cashMinor: 0,
    investmentsMinor: 0,
    receivablesMinor: 0,
    otherAssetsMinor: 0,
    totalAssetsMinor: 0,
    creditCardsMinor: 0,
    loansMinor: 0,
    otherLiabilitiesMinor: 0,
    totalLiabilitiesMinor: 0,
    netWorthMinor: 0,
  };
  for (const account of accounts) {
    if (account.archived) continue;
    const entry = balances.get(account.id);
    const balance = entry ? entry.balanceMinor : account.openingBalanceMinor;
    switch (account.kind) {
      case "cash":
      case "bank":
      case "wallet":
        summary.cashMinor += balance;
        break;
      case "investment":
        summary.investmentsMinor += balance;
        break;
      case "receivable_loan":
        summary.receivablesMinor += balance;
        break;
      case "asset":
        summary.otherAssetsMinor += balance;
        break;
      case "credit_card":
        summary.creditCardsMinor += balance;
        break;
      case "loan":
        summary.loansMinor += balance;
        break;
      case "liability":
        summary.otherLiabilitiesMinor += balance;
        break;
    }
  }
  summary.totalAssetsMinor =
    summary.cashMinor + summary.investmentsMinor + summary.receivablesMinor + summary.otherAssetsMinor;
  summary.totalLiabilitiesMinor = summary.creditCardsMinor + summary.loansMinor + summary.otherLiabilitiesMinor;
  summary.netWorthMinor = summary.totalAssetsMinor - summary.totalLiabilitiesMinor;
  return summary;
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

export function summarizeCashFlow(transactions: LedgerTransaction[]): CashFlowSummary {
  const totals = emptyClassification();
  let transactionCount = 0;
  for (const tx of transactions) {
    if (!isPosted(tx)) continue;
    transactionCount += 1;
    const c = tx.classification;
    totals.incomeMinor += c.incomeMinor;
    totals.expenseMinor += c.expenseMinor;
    totals.taxMinor += c.taxMinor;
    totals.refundMinor += c.refundMinor;
    totals.feeMinor += c.feeMinor;
    totals.interestExpenseMinor += c.interestExpenseMinor;
    totals.interestIncomeMinor += c.interestIncomeMinor;
    totals.realizedGainMinor += c.realizedGainMinor;
    totals.realizedLossMinor += c.realizedLossMinor;
    totals.transferVolumeMinor += c.transferVolumeMinor;
    totals.loanPrincipalInMinor += c.loanPrincipalInMinor;
    totals.loanPrincipalOutMinor += c.loanPrincipalOutMinor;
  }
  const totalIncomeMinor =
    totals.incomeMinor + totals.interestIncomeMinor + totals.realizedGainMinor;
  const grossExpenseMinor =
    totals.expenseMinor + totals.feeMinor + totals.interestExpenseMinor + totals.realizedLossMinor;
  const netExpenseMinor = grossExpenseMinor - totals.refundMinor;
  return {
    totalIncomeMinor,
    totalExpenseMinor: grossExpenseMinor,
    refundsMinor: totals.refundMinor,
    feesMinor: totals.feeMinor,
    interestExpenseMinor: totals.interestExpenseMinor,
    interestIncomeMinor: totals.interestIncomeMinor,
    realizedGainMinor: totals.realizedGainMinor,
    realizedLossMinor: totals.realizedLossMinor,
    netExpenseMinor,
    netCashFlowMinor: totalIncomeMinor - netExpenseMinor,
    transferVolumeMinor: totals.transferVolumeMinor,
    loanPrincipalInMinor: totals.loanPrincipalInMinor,
    loanPrincipalOutMinor: totals.loanPrincipalOutMinor,
    transactionCount,
  };
}

/** Income/expense totals grouped by user-facing category (archived categories keep their totals). */
export function summarizeByCategory(transactions: LedgerTransaction[]): Map<string, CategoryTotals> {
  const map = new Map<string, CategoryTotals>();
  for (const tx of transactions) {
    if (!isPosted(tx) || !tx.categoryId) continue;
    let entry = map.get(tx.categoryId);
    if (!entry) {
      entry = {
        categoryId: tx.categoryId,
        incomeMinor: 0,
        expenseMinor: 0,
        refundMinor: 0,
        transactionCount: 0,
      };
      map.set(tx.categoryId, entry);
    }
    entry.incomeMinor += tx.classification.incomeMinor;
    entry.expenseMinor += tx.classification.expenseMinor;
    entry.refundMinor += tx.classification.refundMinor;
    entry.transactionCount += 1;
  }
  return map;
}

/**
 * Verifies a prospective transaction would not push protected accounts
 * negative, given current balances. Returns violations (empty = OK).
 */
export function validateSufficiency(
  lines: MovementLine[],
  balances: Map<string, AccountBalance>,
): AccountBalance[] {
  const projected = new Map<string, number>();
  for (const [id, entry] of balances) projected.set(id, entry.balanceMinor);
  for (const line of lines) {
    projected.set(line.accountId, (projected.get(line.accountId) ?? 0) + line.effect * line.amountMinor);
  }
  const violations: AccountBalance[] = [];
  for (const [id, value] of projected) {
    const entry = balances.get(id);
    if (!entry) continue;
    if (value < 0 && NEGATIVE_BALANCE_KINDS.has(entry.account.kind)) {
      violations.push({ ...entry, balanceMinor: value });
    }
  }
  return violations;
}

/**
 * Duplicate-submission guard (engine-side check; the repository enforces the
 * authoritative atomic idempotency write in the same Firestore batch).
 */
export function assertIdempotencyKeyAvailable(
  existingKeys: ReadonlySet<string>,
  key: string | undefined,
): void {
  if (key && existingKeys.has(key)) {
    throw new AccountingError(
      `A transaction with idempotency key "${key}" was already posted`,
      "INVALID_AMOUNT",
    );
  }
}
