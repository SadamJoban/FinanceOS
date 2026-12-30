/**
 * FinanceOS core financial domain types.
 *
 * IMPORTANT DESIGN CONTRACTS (see docs/DECISIONS.md):
 * - All monetary values are stored as integer minor units (paise for INR).
 *   Floating point must never be used for authoritative monetary math.
 * - Transaction `lines` are the single source of truth for account effects.
 *   `classification` is a deterministic derivative of `type` + amounts, used
 *   for fast reporting; tests verify both stay consistent.
 * - Posted transactions are immutable. Corrections happen via `reversal`
 *   transactions that mirror the original lines. Nothing is ever deleted.
 * - Internal classifications (type/role) are stable identifiers; user-facing
 *   labels (categories, account names) are customizable display data.
 */

export type CurrencyCode = string; // ISO 4217 alpha code, e.g. "INR"

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

/**
 * Internal account classification. Stable identifier — the display name is
 * user-editable. Determines net-worth grouping and validation semantics.
 */
export type AccountKind =
  | "cash"
  | "bank"
  | "wallet"
  | "credit_card"
  | "loan"
  | "liability"
  | "receivable_loan"
  | "investment"
  | "asset";

export interface FinancialAccount {
  id: string;
  workspaceId: string;
  name: string;
  kind: AccountKind;
  currency: CurrencyCode;
  /** Opening balance in minor units. Positive = money the account starts with (for liabilities: outstanding amount). */
  openingBalanceMinor: number;
  note?: string;
  archived: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
}

export type AccountGroup = "cash" | "asset" | "liability";

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export type TransactionType =
  | "opening_balance"
  | "income"
  | "expense"
  | "transfer"
  | "refund"
  | "loan_received"
  | "loan_given"
  | "loan_repayment_made"
  | "loan_repayment_received"
  | "credit_card_purchase"
  | "credit_card_payment"
  | "investment_buy"
  | "investment_sell"
  | "asset_acquisition"
  | "asset_disposal"
  | "reversal";

export type TransactionStatus = "draft" | "posted" | "cancelled";

/**
 * Classification of one movement line. Roles are internal stable identifiers:
 * they decide whether a movement counts as income, expense, or neither.
 */
export type MovementRole =
  | "opening"
  | "income"
  | "expense"
  | "refund"
  | "transfer"
  | "fee"
  | "interest_income"
  | "interest_expense"
  | "realized_gain"
  | "realized_loss"
  | "loan_principal_in"
  | "loan_principal_out"
  | "receivable_out"
  | "receivable_in"
  | "liability"
  | "liability_payment"
  | "receivable"
  | "investment"
  | "asset";

/** One atomic effect on one account. `amountMinor` is always positive. */
export interface MovementLine {
  accountId: string;
  /** +1 increases the account balance, -1 decreases it. */
  effect: 1 | -1;
  amountMinor: number;
  role: MovementRole;
}

/**
 * Deterministic per-transaction impact summary. Non-overlapping components.
 * Derived by the accounting engine; stored denormalized for efficient reports.
 */
export interface TransactionClassification {
  /** Pure earned income (salary, business revenue). Excludes refunds, transfers, loan principal, interest income, realized gains. */
  incomeMinor: number;
  /** Pure expense, including tax and credit-card purchases. Excludes fees, interest, losses, transfers, loan principal, repayments. */
  expenseMinor: number;
  /** Tax portion of expenses (subset of expenseMinor). */
  taxMinor: number;
  /** Contra-expense refunds. Reduces net expense; never counts as income. */
  refundMinor: number;
  /** Transaction fees/charges (transfer fees, bank charges). Counts as expense. */
  feeMinor: number;
  /** Loan interest paid. Counts as expense. Principal is handled separately. */
  interestExpenseMinor: number;
  /** Loan interest received. Counts as income. */
  interestIncomeMinor: number;
  /** Investment/asset sale gain. Counts as income. */
  realizedGainMinor: number;
  /** Investment/asset sale loss. Counts as expense. */
  realizedLossMinor: number;
  /** Internal transfer volume. Informational only — never income or expense. */
  transferVolumeMinor: number;
  /** Loan principal received (increases liability). Not income. */
  loanPrincipalInMinor: number;
  /** Loan principal repaid (decreases liability). Not expense. */
  loanPrincipalOutMinor: number;
}

/** The persisted ledger record. */
export interface LedgerTransaction {
  id: string;
  workspaceId: string;
  type: TransactionType;
  status: TransactionStatus;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  currency: CurrencyCode;
  note?: string;
  /** User-facing category (display label, archivable). Internal semantics live in type/roles. */
  categoryId?: string;
  lines: MovementLine[];
  classification: TransactionClassification;
  idempotencyKey?: string;
  /** For reversal transactions: the posted transaction being reversed. */
  reversalOf?: string;
  /** For refunds: the original transaction being refunded. */
  originalTransactionId?: string;
  createdAt: string;
  createdBy: string;
  postedAt?: string;
  postedBy?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Transaction inputs (discriminated union — validated by the engine)
// ---------------------------------------------------------------------------

export interface TxBase {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  note?: string;
  categoryId?: string;
  idempotencyKey?: string;
}

export type TransactionInput =
  | (TxBase & { type: "opening_balance"; accountId: string; amountMinor: number })
  | (TxBase & { type: "income"; accountId: string; amountMinor: number })
  | (TxBase & { type: "expense"; accountId: string; amountMinor: number; taxMinor?: number })
  | (TxBase & {
      type: "transfer";
      fromAccountId: string;
      toAccountId: string;
      amountMinor: number;
      feeMinor?: number;
    })
  | (TxBase & {
      type: "refund";
      accountId: string;
      amountMinor: number;
      originalTransactionId?: string;
    })
  | (TxBase & {
      type: "loan_received";
      cashAccountId: string;
      liabilityAccountId: string;
      principalMinor: number;
    })
  | (TxBase & {
      type: "loan_given";
      cashAccountId: string;
      receivableAccountId: string;
      principalMinor: number;
    })
  | (TxBase & {
      type: "loan_repayment_made";
      cashAccountId: string;
      liabilityAccountId: string;
      principalMinor: number;
      interestMinor?: number;
    })
  | (TxBase & {
      type: "loan_repayment_received";
      cashAccountId: string;
      receivableAccountId: string;
      principalMinor: number;
      interestMinor?: number;
    })
  | (TxBase & { type: "credit_card_purchase"; cardAccountId: string; amountMinor: number })
  | (TxBase & {
      type: "credit_card_payment";
      cashAccountId: string;
      cardAccountId: string;
      amountMinor: number;
    })
  | (TxBase & {
      type: "investment_buy";
      cashAccountId: string;
      investmentAccountId: string;
      amountMinor: number;
    })
  | (TxBase & {
      type: "investment_sell";
      cashAccountId: string;
      investmentAccountId: string;
      proceedsMinor: number;
      costBasisMinor: number;
    })
  | (TxBase & {
      type: "asset_acquisition";
      cashAccountId: string;
      assetAccountId: string;
      amountMinor: number;
    })
  | (TxBase & {
      type: "asset_disposal";
      cashAccountId: string;
      assetAccountId: string;
      proceedsMinor: number;
      bookValueMinor: number;
    });

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export interface CashFlowSummary {
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  refundsMinor: number;
  feesMinor: number;
  interestExpenseMinor: number;
  interestIncomeMinor: number;
  realizedGainMinor: number;
  realizedLossMinor: number;
  /** totalExpense − refunds. */
  netExpenseMinor: number;
  /** totalIncome − netExpense. */
  netCashFlowMinor: number;
  transferVolumeMinor: number;
  loanPrincipalInMinor: number;
  loanPrincipalOutMinor: number;
  transactionCount: number;
}

export interface CategoryTotals {
  categoryId: string;
  incomeMinor: number;
  expenseMinor: number;
  refundMinor: number;
  transactionCount: number;
}

export interface NetWorthSummary {
  cashMinor: number;
  investmentsMinor: number;
  receivablesMinor: number;
  otherAssetsMinor: number;
  totalAssetsMinor: number;
  creditCardsMinor: number;
  loansMinor: number;
  otherLiabilitiesMinor: number;
  totalLiabilitiesMinor: number;
  netWorthMinor: number;
}

export interface AccountBalance {
  account: FinancialAccount;
  /** opening + all posted line effects. Signed by normal balance (liabilities positive = outstanding). */
  balanceMinor: number;
  netMovementMinor: number;
}
