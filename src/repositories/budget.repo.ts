/** Budget repository — monthly budgets per category. */

import {
  collection,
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

/** Upserts a monthly budget (deterministic id per month+category). */
export async function setBudget(args: SetBudgetArgs): Promise<string> {
  const { db } = getFirebase();
  const budgetId = `${args.periodMonth}_${args.categoryId ?? "overall"}`;
  const batch = writeBatch(db);
  batch.set(
    workspaceDocRef(args.workspaceId, "budgets", budgetId),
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
  await batch.commit();
  return budgetId;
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
