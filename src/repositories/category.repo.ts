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
  batch.set(workspaceDocRef(args.workspaceId, "categories", categoryId), {
    workspaceId: args.workspaceId,
    name: args.name,
    kind: args.kind,
    archived: false,
    subcategories: args.subcategories ?? [],
    createdBy: args.actorUid,
    createdAt: serverTimestamp(),
  });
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

/** Default expense/income categories seeded for a brand-new workspace. */
export const DEFAULT_CATEGORIES: ReadonlyArray<{ name: string; kind: CategoryRecord["kind"] }> = [
  { name: "Salary", kind: "income" },
  { name: "Business Income", kind: "income" },
  { name: "Other Income", kind: "income" },
  { name: "Food & Groceries", kind: "expense" },
  { name: "Rent & Housing", kind: "expense" },
  { name: "Transport & Fuel", kind: "expense" },
  { name: "Utilities & Bills", kind: "expense" },
  { name: "Shopping", kind: "expense" },
  { name: "Health & Medical", kind: "expense" },
  { name: "Education", kind: "expense" },
  { name: "Travel", kind: "expense" },
  { name: "Entertainment", kind: "expense" },
  { name: "EMI & Loan Interest", kind: "expense" },
  { name: "Fees & Charges", kind: "expense" },
  { name: "Taxes", kind: "expense" },
  { name: "Other Expense", kind: "expense" },
];

/** Seeds default categories in one batch (used at workspace creation). */
export async function seedDefaultCategories(wsId: string, actorUid: string): Promise<void> {
  const { db } = getFirebase();
  const batch = writeBatch(db);
  for (const category of DEFAULT_CATEGORIES) {
    const id = newId("cat");
    batch.set(workspaceDocRef(wsId, "categories", id), {
      workspaceId: wsId,
      name: category.name,
      kind: category.kind,
      archived: false,
      subcategories: [],
      createdBy: actorUid,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function listActiveCategories(wsId: string): Promise<CategoryRecord[]> {
  const { db } = getFirebase();
  const q = query(collection(db, "workspaces", wsId, "categories"), where("archived", "==", false));
  const snap = await getDocs(q);
  const result: CategoryRecord[] = [];
  snap.forEach((d) => result.push(mapCategory(d.id, d.data() as CategoryDocData)));
  return result;
}
