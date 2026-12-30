/**
 * Firestore document ↔ domain object mapping.
 *
 * Storage convention: Firestore `timestamp` fields (createdAt, joinedAt,
 * updatedAt…) are stored with serverTimestamp() and mapped to ISO-8601
 * strings for the domain layer. Business dates (YYYY-MM-DD) stay strings.
 */

import { Timestamp, serverTimestamp, FieldValue } from "firebase/firestore";
import type {
  FinancialAccount,
  LedgerTransaction,
  MovementLine,
  TransactionClassification,
  TransactionStatus,
  TransactionType,
} from "@/types";

export { Timestamp, serverTimestamp };

/**
 * Deep-copies `data` omitting `undefined` values so Firestore writes never
 * receive them (Firestore throws on undefined unless the per-instance flag
 * is set; both layers of protection are in place). Timestamps/FieldValues
 * and arrays are preserved as-is.
 */
export function stripUndefined(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      !(value instanceof Timestamp) &&
      !(value instanceof FieldValue)
    ) {
      out[key] = stripUndefined(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function tsToIso(value: unknown): string | undefined {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string") return value;
  return undefined;
}

export interface AccountDocData {
  workspaceId: string;
  name: string;
  kind: FinancialAccount["kind"];
  currency: string;
  openingBalanceMinor: number;
  note?: string;
  archived: boolean;
  createdAt: unknown;
  createdBy: string;
  updatedAt?: unknown;
}

export function accountFromDoc(id: string, data: AccountDocData): FinancialAccount {
  return {
    id,
    workspaceId: data.workspaceId,
    name: data.name,
    kind: data.kind,
    currency: data.currency,
    openingBalanceMinor: data.openingBalanceMinor,
    note: data.note,
    archived: data.archived,
    createdAt: tsToIso(data.createdAt) ?? "",
    createdBy: data.createdBy,
    updatedAt: tsToIso(data.updatedAt),
  };
}

const KNOWN_TRANSACTION_TYPES: readonly TransactionType[] = [
  "opening_balance", "income", "expense", "transfer", "refund",
  "loan_received", "loan_given", "loan_repayment_made", "loan_repayment_received",
  "credit_card_purchase", "credit_card_payment", "investment_buy", "investment_sell",
  "asset_acquisition", "asset_disposal", "reversal",
];

export interface TransactionDocData {
  workspaceId: string;
  type: string;
  status: string;
  date: string;
  currency: string;
  note?: string;
  categoryId?: string;
  lines: unknown[];
  classification: Record<string, unknown>;
  accountIds?: string[];
  idempotencyKey?: string;
  reversalOf?: string;
  originalTransactionId?: string;
  createdAt: unknown;
  createdBy: string;
}

export function transactionFromDoc(id: string, data: TransactionDocData): LedgerTransaction | null {
  // Defensive decoding: unknown/legacy docs are skipped rather than crashing the UI.
  if (!KNOWN_TRANSACTION_TYPES.includes(data.type as TransactionType)) return null;
  const lines: MovementLine[] = [];
  for (const raw of data.lines ?? []) {
    const line = raw as Record<string, unknown>;
    if (
      typeof line.accountId !== "string" ||
      (line.effect !== 1 && line.effect !== -1) ||
      typeof line.amountMinor !== "number" ||
      typeof line.role !== "string"
    ) {
      return null;
    }
    lines.push({
      accountId: line.accountId,
      effect: line.effect,
      amountMinor: line.amountMinor,
      role: line.role as MovementLine["role"],
    });
  }
  const classification = data.classification as unknown as TransactionClassification;
  return {
    id,
    workspaceId: data.workspaceId,
    type: data.type as TransactionType,
    status: data.status as TransactionStatus,
    date: data.date,
    currency: data.currency,
    note: data.note,
    categoryId: data.categoryId,
    lines,
    classification,
    accountIds: data.accountIds,
    idempotencyKey: data.idempotencyKey,
    reversalOf: data.reversalOf,
    originalTransactionId: data.originalTransactionId,
    createdAt: tsToIso(data.createdAt) ?? "",
    createdBy: data.createdBy,
  } as LedgerTransaction;
}
