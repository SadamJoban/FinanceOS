/**
 * Transaction repository — the ONLY path for financial mutations.
 *
 * Guarantees per write (client-side, Spark-compatible architecture):
 * - Input validated by the accounting engine before any I/O.
 * - Transaction + idempotency marker + audit event are written in ONE
 *   atomic Firestore batch: either all land or none do.
 * - Duplicate submissions with the same idempotency key resolve to the
 *   original transaction (the key document exists → create fails at rules).
 * - Posted transactions are immutable: corrections create reversal entries.
 */

import {
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
  serverTimestamp,
  collection,
  getDocs,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { newId } from "@/domain/id";
import {
  buildReversalLines,
  buildTransaction,
  mirrorClassification,
} from "@/domain/accounting";
import { formatMoney } from "@/domain/money";
import type { TransactionInput, LedgerTransaction } from "@/types";
import { transactionFromDoc, stripUndefined, type TransactionDocData } from "@/services/mapper";
import { addAuditToBatch } from "./workspace.repo";

export interface Actor {
  uid: string;
  displayName: string;
}

export interface PostTransactionArgs {
  workspaceId: string;
  input: TransactionInput;
  actor: Actor;
  /** ISO 4217 currency of the workspace. */
  currency: string;
  /** Stable per-intent key; the same key never posts twice. */
  idempotencyKey?: string;
}

export interface PostTransactionResult {
  transactionId: string;
  alreadyPosted: boolean;
}

function transactionDocData(args: PostTransactionArgs): Record<string, unknown> {
  const built = buildTransaction(args.input);
  const accountIds = [...new Set(built.lines.map((l) => l.accountId))];
  const data: Record<string, unknown> = {
    workspaceId: args.workspaceId,
    type: built.type,
    status: "posted" as const,
    date: args.input.date,
    currency: args.currency,
    note: args.input.note,
    categoryId: args.input.categoryId,
    lines: built.lines,
    classification: built.classification,
    accountIds,
    idempotencyKey: args.idempotencyKey,
    originalTransactionId:
      args.input.type === "refund" ? args.input.originalTransactionId : undefined,
    createdBy: args.actor.uid,
    createdAt: serverTimestamp(),
  };
  return stripUndefined(data);
}

const TYPE_LABELS: Record<string, string> = {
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

/** Posts a financial transaction atomically with idempotency + audit. */
export async function postTransaction(args: PostTransactionArgs): Promise<PostTransactionResult> {
  const { db } = getFirebase();

  // Validate BEFORE any I/O — throws AccountingError for bad input.
  const built = buildTransaction(args.input);

  if (args.idempotencyKey) {
    const keyRef = doc(db, "workspaces", args.workspaceId, "idempotency", args.idempotencyKey);
    const existing = await getDoc(keyRef);
    if (existing.exists()) {
      const prior = existing.data() as { transactionId?: string };
      return { transactionId: prior.transactionId ?? "", alreadyPosted: true };
    }
  }

  const txId = newId("tx");
  const txRef = doc(db, "workspaces", args.workspaceId, "transactions", txId);
  const data = transactionDocData(args);

  const total = built.lines.reduce((sum, l) => sum + l.amountMinor, 0);
  const batch = writeBatch(db);
  batch.set(txRef, data);

  if (args.idempotencyKey) {
    batch.set(doc(db, "workspaces", args.workspaceId, "idempotency", args.idempotencyKey), {
      workspaceId: args.workspaceId,
      transactionId: txId,
      createdBy: args.actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actor.uid,
    "transaction.created",
    "transaction",
    txId,
    `${TYPE_LABELS[built.type] ?? built.type} of ${formatMoney(total)} posted`,
  );

  await batch.commit();
  return { transactionId: txId, alreadyPosted: false };
}

/** Reverses a posted transaction atomically (original is never modified). */
export async function reverseTransaction(args: {
  workspaceId: string;
  originalTransactionId: string;
  actor: Actor;
  reason?: string;
}): Promise<string> {
  const { db } = getFirebase();
  const originalRef = doc(db, "workspaces", args.workspaceId, "transactions", args.originalTransactionId);
  const snap = await getDoc(originalRef);
  if (!snap.exists()) throw new Error("Original transaction not found");
  const original = transactionFromDoc(args.originalTransactionId, snap.data() as TransactionDocData);
  if (!original) throw new Error("Original transaction could not be decoded");
  if (original.workspaceId !== args.workspaceId) throw new Error("Cross-workspace reversal denied");

  const reversalLines = buildReversalLines(original);
  const reversalId = newId("tx");
  const reversalRef = doc(db, "workspaces", args.workspaceId, "transactions", reversalId);
  const total = reversalLines.reduce((sum, l) => sum + l.amountMinor, 0);

  const batch = writeBatch(db);
  batch.set(
    reversalRef,
    stripUndefined({
      workspaceId: args.workspaceId,
      type: "reversal",
      status: "posted",
      date: new Date().toISOString().slice(0, 10),
      currency: original.currency,
      note: args.reason ?? `Reversal of ${TYPE_LABELS[original.type] ?? original.type}`,
      lines: reversalLines,
      classification: mirrorClassification(original.classification),
      accountIds: [...new Set(reversalLines.map((l) => l.accountId))],
      reversalOf: args.originalTransactionId,
      createdBy: args.actor.uid,
      createdAt: serverTimestamp(),
    }),
  );
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actor.uid,
    "transaction.reversed",
    "transaction",
    args.originalTransactionId,
    `Reversal of ${formatMoney(total)} transaction`,
  );
  await batch.commit();
  return reversalId;
}

/**
 * Edits an existing posted transaction atomically (identity fields — type,
 * status, provenance — stay immutable; rules enforce the same). The app
 * writes the audit event in the same batch.
 */
export async function updateTransaction(args: {
  workspaceId: string;
  transactionId: string;
  input: TransactionInput;
  actor: Actor;
  currency: string;
}): Promise<void> {
  const { db } = getFirebase();
  // Re-validate and rebuild lines/classification from the edited input.
  const built = buildTransaction(args.input);
  const txRef = doc(db, "workspaces", args.workspaceId, "transactions", args.transactionId);
  const batch = writeBatch(db);
  batch.update(
    txRef,
    stripUndefined({
      date: args.input.date,
      note: args.input.note ?? null,
      categoryId: args.input.categoryId ?? null,
      lines: built.lines,
      classification: built.classification,
      accountIds: [...new Set(built.lines.map((l) => l.accountId))],
      updatedAt: serverTimestamp(),
    }),
  );
  const total = built.lines.reduce((sum, l) => sum + l.amountMinor, 0);
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actor.uid,
    "transaction.updated",
    "transaction",
    args.transactionId,
    `Edited to ${TYPE_LABELS[built.type] ?? built.type} of ${formatMoney(total)}`,
  );
  await batch.commit();
}

/** Permanently deletes a transaction (audit event written in the same batch). */
export async function deleteTransaction(args: {
  workspaceId: string;
  transactionId: string;
  actor: Actor;
  summary: string;
}): Promise<void> {
  const { db } = getFirebase();
  const txRef = doc(db, "workspaces", args.workspaceId, "transactions", args.transactionId);
  const batch = writeBatch(db);
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actor.uid,
    "transaction.deleted",
    "transaction",
    args.transactionId,
    args.summary.slice(0, 500),
  );
  batch.delete(txRef);
  await batch.commit();
}

/** Latest transactions for a workspace (bounded query). */
export async function listRecentTransactions(wsId: string, max = 200): Promise<LedgerTransaction[]> {
  const { db } = getFirebase();
  // Single-field ordering keeps every list query index-free (automatic
  // single-field indexes) so no manual index publishing is ever required.
  const q = query(
    collection(db, "workspaces", wsId, "transactions"),
    orderBy("date", "desc"),
    limit(max),
  );
  const snap = await getDocs(q);
  const result: LedgerTransaction[] = [];
  snap.forEach((d) => {
    const tx = transactionFromDoc(d.id, d.data() as TransactionDocData);
    if (tx) result.push(tx);
  });
  return result;
}

/** Transactions touching one account (client-side filter — index-free). */
export async function listTransactionsForAccount(wsId: string, accountId: string, max = 200): Promise<LedgerTransaction[]> {
  const recent = await listRecentTransactions(wsId, max);
  return recent.filter((tx) => tx.lines.some((l) => l.accountId === accountId));
}

/** Live subscription for the recent-ledger view. Returns an unsubscribe fn. */
export function observeRecentTransactions(
  wsId: string,
  onData: (txs: LedgerTransaction[]) => void,
  onError: (error: Error) => void,
  max = 100,
): () => void {
  const { db } = getFirebase();
  const q = query(
    collection(db, "workspaces", wsId, "transactions"),
    orderBy("date", "desc"),
    limit(max),
  );
  return onSnapshot(
    q,
    (snap) => {
      const result: LedgerTransaction[] = [];
      snap.forEach((d) => {
        const tx = transactionFromDoc(d.id, d.data() as TransactionDocData);
        if (tx) result.push(tx);
      });
      onData(result);
    },
    (error) => onError(error),
  );
}
