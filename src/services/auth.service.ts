/**
 * Authentication service — Google sign-in, session observation, profile
 * bootstrap. All Firebase Auth access is funnelled through this module; UI
 * components never call the SDK directly.
 */

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import type { UserProfileDoc } from "@/types/security";
import { tsToIso } from "./mapper";

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export function toAppUser(user: User | null): AppUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export function observeAuth(callback: (user: AppUser | null) => void): () => void {
  const { auth } = getFirebase();
  return onAuthStateChanged(auth, (user) => callback(toAppUser(user)));
}

/**
 * Google sign-in via popup, falling back to a full-page redirect when the
 * popup is blocked (common on mobile / strict browsers).
 */
export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebase();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw error;
  }
}

export async function signOut(): Promise<void> {
  const { auth } = getFirebase();
  await fbSignOut(auth);
}

/** Loads the users/{uid} profile document (creates it on first sign-in). */
export async function ensureUserProfile(user: AppUser): Promise<UserProfileDoc | null> {
  const { db } = getFirebase();
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const profile: Record<string, unknown> = {
      uid: user.uid,
      displayName: user.displayName ?? "New user",
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      workspaceIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return {
      uid: user.uid,
      displayName: profile.displayName as string,
      email: user.email ?? undefined,
      photoURL: user.photoURL ?? undefined,
      workspaceIds: [],
      createdAt: new Date().toISOString(),
    };
  }
  const data = snap.data() as Record<string, unknown>;
  // Keep the profile consistent with the latest Google identity.
  const updates: Record<string, unknown> = {};
  if (data.displayName !== (user.displayName ?? "New user") && user.displayName) {
    updates.displayName = user.displayName;
  }
  if (data.photoURL !== user.photoURL && user.photoURL) updates.photoURL = user.photoURL;
  if (Object.keys(updates).length > 0) {
    updates.updatedAt = serverTimestamp();
    await updateDoc(ref, updates);
  }
  return {
    uid: user.uid,
    displayName: (updates.displayName as string) ?? (data.displayName as string),
    email: (data.email as string) ?? undefined,
    photoURL: (data.photoURL as string) ?? undefined,
    defaultWorkspaceId: data.defaultWorkspaceId as string | undefined,
    workspaceIds: (data.workspaceIds as string[]) ?? [],
    createdAt: tsToIso(data.createdAt) ?? "",
    updatedAt: tsToIso(data.updatedAt),
  };
}
