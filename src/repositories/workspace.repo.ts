/**
 * Workspace repository — tenant lifecycle. Creating a workspace writes the
 * workspace doc, the OWNER membership, the user profile link, and the audit
 * event in ONE atomic batch (rules rely on the workspace doc not existing
 * when the owner membership is created in the same batch).
 */

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { newId } from "@/domain/id";
import { DEFAULT_CATEGORY_SEED } from "@/lib/defaultCategories";
import { permissionsForRole } from "@/types/security";
import { tsToIso, stripUndefined } from "@/services/mapper";

export interface WorkspaceRecord {
  id: string;
  name: string;
  ownerId: string;
  currency: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

function mapWorkspace(id: string, data: Record<string, unknown>): WorkspaceRecord {
  return {
    id,
    name: data.name as string,
    ownerId: data.ownerId as string,
    currency: data.currency as string,
    createdBy: data.createdBy as string,
    createdAt: tsToIso(data.createdAt) ?? "",
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function fetchWorkspace(wsId: string): Promise<WorkspaceRecord | null> {
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, "workspaces", wsId));
  if (!snap.exists()) return null;
  return mapWorkspace(wsId, snap.data());
}

export async function fetchWorkspaces(ids: string[]): Promise<WorkspaceRecord[]> {
  const results = await Promise.all(ids.map((id) => fetchWorkspace(id)));
  return results.filter((ws): ws is WorkspaceRecord => ws !== null);
}

export interface CreateWorkspaceArgs {
  uid: string;
  displayName: string;
  photoURL?: string | null;
  name: string;
  currency: string;
}

export async function createWorkspace(args: CreateWorkspaceArgs): Promise<string> {
  const { db } = getFirebase();
  const wsId = newId("ws");
  const now = serverTimestamp();
  const batch = writeBatch(db);

  const wsRef = doc(db, "workspaces", wsId);
  const workspaceData: Record<string, unknown> = {
    name: args.name,
    ownerId: args.uid,
    currency: args.currency,
    createdBy: args.uid,
    createdAt: now,
    memberCount: 1,
  };
  batch.set(wsRef, stripUndefined(workspaceData));

  const memberRef = doc(db, "workspaces", wsId, "members", args.uid);
  batch.set(
    memberRef,
    stripUndefined({
      uid: args.uid,
      displayName: args.displayName,
      photoURL: args.photoURL ?? null,
      roleId: "OWNER",
      permissionKeys: permissionsForRole("OWNER"),
      status: "active",
      joinedAt: now,
      createdAt: now,
      createdBy: args.uid,
    }),
  );

  const userRef = doc(db, "users", args.uid);
  batch.update(userRef, {
    workspaceIds: arrayUnion(wsId),
    defaultWorkspaceId: wsId,
    updatedAt: serverTimestamp(),
  });

  const auditRef = doc(db, "workspaces", wsId, "auditLogs", newId("audit"));
  batch.set(
    auditRef,
    stripUndefined({
      workspaceId: wsId,
      actorId: args.uid,
      action: "workspace.created",
      targetType: "workspace",
      targetId: wsId,
      summary: `Workspace "${args.name}" created`,
      createdAt: now,
    }),
  );

  // Seed default display categories in the SAME atomic batch (rules validate
  // permissions against the post-batch membership, so this passes at creation).
  for (const category of DEFAULT_CATEGORY_SEED) {
    batch.set(doc(db, "workspaces", wsId, "categories", newId("cat")), {
      workspaceId: wsId,
      name: category.name,
      kind: category.kind,
      archived: false,
      subcategories: [],
      createdBy: args.uid,
      createdAt: now,
    });
  }

  await batch.commit();
  return wsId;
}

export async function renameWorkspace(
  wsId: string,
  uid: string,
  name: string,
): Promise<void> {
  const { db } = getFirebase();
  await updateDoc(doc(db, "workspaces", wsId), {
    name,
    updatedAt: serverTimestamp(),
  });
  await writeAuditEvent(wsId, uid, "workspace.renamed", "workspace", wsId, `Renamed to "${name}"`);
}

/**
 * Appends an audit event. Used standalone (fire-and-forget with error
 * capture) and inside larger batches by other repositories.
 */
export async function writeAuditEvent(
  wsId: string,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): Promise<void> {
  const { db } = getFirebase();
  await setDoc(
    doc(db, "workspaces", wsId, "auditLogs", newId("audit")),
    stripUndefined({
      workspaceId: wsId,
      actorId,
      action,
      targetType,
      targetId,
      summary,
      createdAt: serverTimestamp(),
    }),
  );
}

/** Adds an audit event to an existing batch (same atomic commit). */
export function addAuditToBatch(
  batch: ReturnType<typeof writeBatch>,
  wsId: string,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): void {
  const { db } = getFirebase();
  batch.set(
    doc(db, "workspaces", wsId, "auditLogs", newId("audit")),
    stripUndefined({
      workspaceId: wsId,
      actorId,
      action,
      targetType,
      targetId,
      summary,
      createdAt: serverTimestamp(),
    }),
  );
}

/**
 * Permanently deletes a workspace and ALL its subcollection data
 * (owner-only). Batches are committed sequentially; the user profile's
 * workspaceIds array is cleaned afterwards. Best for MVP-scale data volumes.
 */
export async function deleteWorkspaceCascade(wsId: string, uid: string): Promise<void> {
  const { db } = getFirebase();
  const SUBCOLLECTIONS = [
    "members", "accounts", "transactions", "categories", "budgets",
    "idempotency", "auditLogs", "invitations", "notifications",
    "journalEntries", "goals", "loans", "loanPayments", "investments",
    "investmentTransactions", "assets", "liabilities", "receivables",
    "payables", "bills", "subscriptions", "recurring", "insurance",
    "taxRecords", "documents", "customFieldDefinitions", "reports",
  ];
  for (const sub of SUBCOLLECTIONS) {
    const snap = await getDocs(collection(db, "workspaces", wsId, sub));
    if (snap.empty) continue;
    let batch = writeBatch(db);
    let count = 0;
    snap.forEach((d) => {
      batch.delete(d.ref);
      count += 1;
      if (count >= 400) {
        const pending = batch;
        void pending.commit();
        batch = writeBatch(db);
        count = 0;
      }
    });
    await batch.commit();
  }
  await deleteDoc(doc(db, "workspaces", wsId));
  await updateDoc(doc(db, "users", uid), {
    workspaceIds: arrayRemove(wsId),
    updatedAt: serverTimestamp(),
  });
}

export function workspaceColRef(wsId: string, sub: string) {
  const { db } = getFirebase();
  return collection(db, "workspaces", wsId, sub);
}

export function workspaceDocRef(wsId: string, sub: string, id: string) {
  const { db } = getFirebase();
  return doc(db, "workspaces", wsId, sub, id);
}

export { setDoc };
