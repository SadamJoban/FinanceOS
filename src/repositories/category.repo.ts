/** Category repository — display labels are customizable; archive, never delete. */

import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { newId } from "@/domain/id";
import { addAuditToBatch, workspaceDocRef } from "./workspace.repo";
import { stripUndefined } from "@/services/mapper";

export interface CategoryRecord {
  id: string;
  workspaceId: string;
  name: string;
  kind: "income" | "expense" | "both";
  archived: boolean;
  subcategories?: string[];
  createdBy: string;
  createdAt: string;
}

export interface CategoryDocData {
  workspaceId: string;
  name: string;
  kind: CategoryRecord["kind"];
  archived: boolean;
  subcategories?: string[];
  createdBy: string;
  createdAt: unknown;
  updatedAt?: unknown;
}

function mapCategory(id: string, data: CategoryDocData): CategoryRecord {
  return {
    id,
    workspaceId: data.workspaceId,
    name: data.name,
    kind: data.kind,
    archived: data.archived,
    subcategories: data.subcategories,
    createdBy: data.createdBy,
    createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
  };
}

export interface CreateCategoryArgs {
  workspaceId: string;
  actorUid: string;
  name: string;
  kind: CategoryRecord["kind"];
  subcategories?: string[];
}

export async function createCategory(args: CreateCategoryArgs): Promise<string> {
  const { db } = getFirebase();
  const categoryId = newId("cat");
  const batch = writeBatch(db);
  batch.set(
    workspaceDocRef(args.workspaceId, "categories", categoryId),
    stripUndefined({
      workspaceId: args.workspaceId,
      name: args.name,
      kind: args.kind,
      archived: false,
      subcategories: args.subcategories ?? [],
      createdBy: args.actorUid,
      createdAt: serverTimestamp(),
    }),
  );
  addAuditToBatch(batch, args.workspaceId, args.actorUid, "category.created", "category", categoryId,
    `Category "${args.name}" created`);
  await batch.commit();
  return categoryId;
}

export async function updateCategory(args: {
  workspaceId: string;
  categoryId: string;
  name?: string;
  archived?: boolean;
  subcategories?: string[];
}): Promise<void> {
  const { db } = getFirebase();
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (args.name !== undefined) updates.name = args.name;
  if (args.archived !== undefined) updates.archived = args.archived;
  if (args.subcategories !== undefined) updates.subcategories = args.subcategories;
  await updateDoc(doc(db, "workspaces", args.workspaceId, "categories", args.categoryId), updates);
}

/** Permanently deletes a category (audit event in the same batch). Historical transactions keep the category id. */
export async function deleteCategory(args: {
  workspaceId: string;
  categoryId: string;
  actorUid: string;
  name: string;
}): Promise<void> {
  const { db } = getFirebase();
  const batch = writeBatch(db);
  addAuditToBatch(
    batch,
    args.workspaceId,
    args.actorUid,
    "category.deleted",
    "category",
    args.categoryId,
    `Category "${args.name}" deleted`,
  );
  batch.delete(doc(db, "workspaces", args.workspaceId, "categories", args.categoryId));
  await batch.commit();
}

export async function listCategories(wsId: string): Promise<CategoryRecord[]> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, "workspaces", wsId, "categories"));
  const result: CategoryRecord[] = [];
  snap.forEach((d) => result.push(mapCategory(d.id, d.data() as CategoryDocData)));
  return result;
}

export function observeCategories(
  wsId: string,
  onData: (categories: CategoryRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  const { db } = getFirebase();
  const q = query(collection(db, "workspaces", wsId, "categories"), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snap) => {
      const result: CategoryRecord[] = [];
      snap.forEach((d) => result.push(mapCategory(d.id, d.data() as CategoryDocData)));
      onData(result);
    },
    (error) => onError(error),
  );
}

/** Default categories now live in @/lib/defaultCategories and are seeded with workspace creation. */
export { DEFAULT_CATEGORY_SEED as DEFAULT_CATEGORIES } from "@/lib/defaultCategories";

export async function listActiveCategories(wsId: string): Promise<CategoryRecord[]> {
  const { db } = getFirebase();
  const q = query(collection(db, "workspaces", wsId, "categories"), where("archived", "==", false));
  const snap = await getDocs(q);
  const result: CategoryRecord[] = [];
  snap.forEach((d) => result.push(mapCategory(d.id, d.data() as CategoryDocData)));
  return result;
}
