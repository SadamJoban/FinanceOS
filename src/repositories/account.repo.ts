/** Account repository — accounts are archive-only (never deleted). */

import { onSnapshot, orderBy, query, serverTimestamp, where } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { newId } from "@/domain/id";
import type { AccountKind, FinancialAccount } from "@/types";
import { addAuditToBatch, writeAuditEvent, workspaceDocRef } from "./workspace.repo";
import { writeBatch, getDocs, collection, doc, updateDoc } from "firebase/firestore";
import { accountFromDoc, stripUndefined, type AccountDocData } from "@/services/mapper";

export interface CreateAccountArgs {
  workspaceId: string;
  actorUid: string;
  name: string;
  kind: AccountKind;
  currency: string;
  openingBalanceMinor: number;
  note?: string;
}

export async function createAccount(args: CreateAccountArgs): Promise<string> {
  const { db } = getFirebase();
  const accountId = newId("acc");
  const batch = writeBatch(db);
  batch.set(
    workspaceDocRef(args.workspaceId, "accounts", accountId),
    stripUndefined({
      workspaceId: args.workspaceId,
      id: accountId,
      name: args.name,
      kind: args.kind,
      currency: args.currency,
      openingBalanceMinor: args.openingBalanceMinor,
      note: args.note,
      archived: false,
      createdBy: args.actorUid,
      createdAt: serverTimestamp(),
    }),
  );
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actorUid,
    "account.created",
    "account",
    accountId,
    `Account "${args.name}" (${args.kind}) created`,
  );
  await batch.commit();
  return accountId;
}

export async function updateAccount(args: {
  workspaceId: string;
  accountId: string;
  actorUid: string;
  name?: string;
  note?: string;
  archived?: boolean;
}): Promise<void> {
  const { db } = getFirebase();
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (args.name !== undefined) updates.name = args.name;
  if (args.note !== undefined) updates.note = args.note;
  if (args.archived !== undefined) updates.archived = args.archived;
  await updateDoc(doc(db, "workspaces", args.workspaceId, "accounts", args.accountId), updates);
  if (args.archived !== undefined) {
    await writeAuditEvent(args.workspaceId, args.actorUid, "account.archived", "account", args.accountId,
      `Account ${args.name ?? args.accountId} ${args.archived ? "archived" : "restored"}`);
  }
}

export async function listAccounts(wsId: string): Promise<FinancialAccount[]> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, "workspaces", wsId, "accounts"));
  const accounts: FinancialAccount[] = [];
  snap.forEach((d) => accounts.push(accountFromDoc(d.id, d.data() as AccountDocData)));
  return accounts;
}

export function observeAccounts(
  wsId: string,
  onData: (accounts: FinancialAccount[]) => void,
  onError: (error: Error) => void,
): () => void {
  const { db } = getFirebase();
  const q = query(
    collection(db, "workspaces", wsId, "accounts"),
    orderBy("createdAt", "asc"),
  );
  return onSnapshot(
    q,
    (snap) => {
      const accounts: FinancialAccount[] = [];
      snap.forEach((d) => accounts.push(accountFromDoc(d.id, d.data() as AccountDocData)));
      onData(accounts);
    },
    (error) => onError(error),
  );
}

/** Permanently deletes an account (audit event in the same batch). Historical ledger entries keep the account id. */
export async function deleteAccount(args: {
  workspaceId: string;
  accountId: string;
  actorUid: string;
  name: string;
}): Promise<void> {
  const { db } = getFirebase();
  const batch = writeBatch(db);
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actorUid,
    "account.deleted",
    "account",
    args.accountId,
    `Account "${args.name}" deleted`,
  );
  batch.delete(doc(db, "workspaces", args.workspaceId, "accounts", args.accountId));
  await batch.commit();
}

/** Active (non-archived) accounts only. */
export async function listActiveAccounts(wsId: string): Promise<FinancialAccount[]> {
  const { db } = getFirebase();
  const q = query(collection(db, "workspaces", wsId, "accounts"), where("archived", "==", false));
  const snap = await getDocs(q);
  const accounts: FinancialAccount[] = [];
  snap.forEach((d) => accounts.push(accountFromDoc(d.id, d.data() as AccountDocData)));
  return accounts;
}
