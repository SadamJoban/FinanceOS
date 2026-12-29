import { formatMoney } from "@/domain/money";
import type { TransactionType } from "@/types";

/** Tabular-format money text in the data font. */
export function Amount({
  minor,
  currency,
  signed = false,
  className = "",
}: {
  minor: number;
  currency: string;
  signed?: boolean;
  className?: string;
}) {
  const sign = signed && minor > 0 ? "+" : "";
  return (
    <span className={`num ${className}`}>
      {sign}
      {formatMoney(minor, currency)}
    </span>
  );
}

/** Color mapping for transaction type display. */
export const TYPE_COLORS: Record<TransactionType, string> = {
  opening_balance: "text-neutral",
  income: "text-income",
  expense: "text-expense",
  transfer: "text-transfer",
  refund: "text-income",
  loan_received: "text-warning",
  loan_given: "text-warning",
  loan_repayment_made: "text-transfer",
  loan_repayment_received: "text-transfer",
  credit_card_purchase: "text-expense",
  credit_card_payment: "text-transfer",
  investment_buy: "text-investment",
  investment_sell: "text-investment",
  asset_acquisition: "text-investment",
  asset_disposal: "text-investment",
  reversal: "text-neutral",
};
