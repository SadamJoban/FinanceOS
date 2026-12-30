/** Budget repository — monthly budgets per category. */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { addAuditToBatch, workspaceDocRef } from "./workspace.repo";
import { tsToIso, stripUndefined } from "@/services/mapper";

export interface BudgetRecord {
  id: string;
  workspaceId: string;
  name: string;
  categoryId?: string;
  amountMinor: number;
  /** Month key, e.g. "2026-01". */
  periodMonth: string;
  note?: string;
  archived: boolean;
  createdBy: string;
  createdAt: string;
}

export interface BudgetDocData {
  workspaceId: string;
  name: string;
  categoryId?: string;
  amountMinor: number;
  periodMonth: string;
  note?: string;
  archived: boolean;
  createdBy: string;
  createdAt: unknown;
  updatedAt?: unknown;
}

function mapBudget(id: string, data: BudgetDocData): BudgetRecord {
  return {
    id,
    workspaceId: data.workspaceId,
    name: data.name,
    categoryId: data.categoryId,
    amountMinor: data.amountMinor,
    periodMonth: data.periodMonth,
    note: data.note,
    archived: data.archived,
    createdBy: data.createdBy,
    createdAt: tsToIso(data.createdAt) ?? "",
  };
}

export interface SetBudgetArgs {
  workspaceId: string;
  actorUid: string;
  periodMonth: string;
  categoryId?: string;
  name: string;
  amountMinor: number;
  note?: string;
}

/** Upserts a monthly budget (deterministic id per month+category).
 * Create uses set(); an existing budget is UPDATED (never overwriting
 * createdAt — rules require it immutable). */
export async function setBudget(args: SetBudgetArgs): Promise<string> {
  const { db } = getFirebase();
  const budgetId = `${args.periodMonth}_${args.categoryId ?? "overall"}`;
  const ref = workspaceDocRef(args.workspaceId, "budgets", budgetId);
  const existing = await getDoc(ref);
  const batch = writeBatch(db);
  if (existing.exists()) {
    batch.update(
      ref,
      stripUndefined({
        name: args.name,
        categoryId: args.categoryId ?? null,
        amountMinor: args.amountMinor,
        note: args.note ?? null,
        archived: false,
        updatedAt: serverTimestamp(),
      }),
    );
    addAuditToBatch(batch, args.workspaceId, args.actorUid, "budget.updated", "budget", budgetId,
      `Budget "${args.name}" for ${args.periodMonth} updated to ${args.amountMinor}`);
  } else {
    batch.set(
      ref,
      stripUndefined({
        workspaceId: args.workspaceId,
        name: args.name,
        categoryId: args.categoryId,
        amountMinor: args.amountMinor,
        periodMonth: args.periodMonth,
        note: args.note,
        archived: false,
        createdBy: args.actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    addAuditToBatch(batch, args.workspaceId, args.actorUid, "budget.set", "budget", budgetId,
      `Budget "${args.name}" for ${args.periodMonth} set to ${args.amountMinor}`);
  }
  await batch.commit();
  return budgetId;
}

/** Permanently deletes a budget (audit event in the same batch). */
export async function deleteBudget(args: {
  workspaceId: string;
  budgetId: string;
  actorUid: string;
  name: string;
}): Promise<void> {
  const { db } = getFirebase();
  const batch = writeBatch(db);
  addAuditToBatch(batch, args.workspaceId, args.actorUid, "budget.deleted", "budget", args.budgetId,
    `Budget "${args.name}" deleted`);
  batch.delete(doc(db, "workspaces", args.workspaceId, "budgets", args.budgetId));
  await batch.commit();
}

export async function listBudgetsForMonth(wsId: string, periodMonth: string): Promise<BudgetRecord[]> {
  const { db } = getFirebase();
  const q = query(
    collection(db, "workspaces", wsId, "budgets"),
    where("periodMonth", "==", periodMonth),
  );
  const snap = await getDocs(q);
  const result: BudgetRecord[] = [];
  snap.forEach((d) => result.push(mapBudget(d.id, d.data() as BudgetDocData)));
  return result;
}

export async function listAllBudgets(wsId: string): Promise<BudgetRecord[]> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, "workspaces", wsId, "budgets"));
  const result: BudgetRecord[] = [];
  snap.forEach((d) => result.push(mapBudget(d.id, d.data() as BudgetDocData)));
  return result;
}

export function observeBudgets(
  wsId: string,
  onData: (budgets: BudgetRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  const { db } = getFirebase();
  return onSnapshot(
    collection(db, "workspaces", wsId, "budgets"),
    (snap) => {
      const result: BudgetRecord[] = [];
      snap.forEach((d) => result.push(mapBudget(d.id, d.data() as BudgetDocData)));
      onData(result);
    },
    (error) => onError(error),
  );
}
