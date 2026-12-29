/** User-facing labels for internal classifications (stable keys, editable copy). */

import type { AccountKind, TransactionType } from "@/types";

export const TYPE_LABELS: Record<TransactionType, string> = {
  opening_balance: "Opening balance",
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  refund: "Refund",
  loan_received: "Loan received",
  loan_given: "Loan given",
  loan_repayment_made: "Loan repayment",
  loan_repayment_received: "Loan repaid to us",
  credit_card_purchase: "Card purchase",
  credit_card_payment: "Card bill payment",
  investment_buy: "Investment bought",
  investment_sell: "Investment sold",
  asset_acquisition: "Asset acquired",
  asset_disposal: "Asset disposed",
  reversal: "Reversal",
};

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "Cash",
  bank: "Bank account",
  wallet: "Wallet",
  credit_card: "Credit card",
  loan: "Loan (borrowed)",
  liability: "Other liability",
  receivable_loan: "Loan given (receivable)",
  investment: "Investment",
  asset: "Asset",
};

/** Which kinds appear in the "cash accounts" picker for income/expense. */
export const CASH_KINDS: readonly AccountKind[] = ["cash", "bank", "wallet"];
export const LIABILITY_KINDS: readonly AccountKind[] = ["credit_card", "loan", "liability"];
