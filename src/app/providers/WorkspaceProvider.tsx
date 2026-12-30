import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { collection, doc, getDoc, getDocs, onSnapshot, updateDoc, serverTimestamp } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { fetchWorkspaces } from "@/repositories/workspace.repo";
import { useAuth } from "./AuthProvider";
import { hasPermission, type PermissionKey, type WorkspaceMemberDoc } from "@/types/security";
import { tsToIso } from "@/services/mapper";
import type { WorkspaceRecord } from "@/repositories/workspace.repo";

export interface MemberRecord {
  uid: string;
  displayName: string;
  photoURL?: string;
  roleId: WorkspaceMemberDoc["roleId"];
  permissionKeys: string[];
  status: WorkspaceMemberDoc["status"];
  joinedAt?: string;
}

interface WorkspaceContextValue {
  workspaces: WorkspaceRecord[];
  workspacesLoading: boolean;
  activeWorkspace: WorkspaceRecord | null;
  activeWorkspaceId: string | null;
  setActiveWorkspaceId: (id: string) => void;
  member: MemberRecord | null;
  memberLoading: boolean;
  can: (permission: PermissionKey) => boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function storageKey(uid: string): string {
  return `financeos.activeWorkspace.${uid}`;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(true);
  const [activeWorkspaceId, setActive] = useState<string | null>(null);
  const [member, setMember] = useState<MemberRecord | null>(null);
  const [memberLoading, setMemberLoading] = useState(false);

  // Load the user's workspaces whenever the profile changes.
  useEffect(() => {
    if (!profile) {
      setWorkspaces([]);
      setWorkspacesLoading(false);
      return;
    }
    let cancelled = false;
    setWorkspacesLoading(true);
    fetchWorkspaces(profile.workspaceIds ?? [])
      .then((ws) => {
        if (cancelled) return;
        setWorkspaces(ws);
        // Restore/choose the active workspace once.
        setActive((current) => {
          if (current && ws.some((w) => w.id === current)) return current;
          const stored = window.localStorage.getItem(storageKey(profile.uid));
          if (stored && ws.some((w) => w.id === stored)) return stored;
          if (profile.defaultWorkspaceId && ws.some((w) => w.id === profile.defaultWorkspaceId)) {
            return profile.defaultWorkspaceId;
          }
          return ws[0]?.id ?? null;
        });
      })
      .finally(() => {
        if (!cancelled) setWorkspacesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  // Live membership snapshot for the active workspace → permission model.
  useEffect(() => {
    if (!user || !activeWorkspaceId) {
      setMember(null);
      setMemberLoading(false);
      return undefined;
    }
    setMemberLoading(true);
    const { db } = getFirebase();
    const ref = doc(db, "workspaces", activeWorkspaceId, "members", user.uid);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        const data = snap.data() as Record<string, unknown> | undefined;
        if (!snap.exists() || !data) {
          setMember(null);
        } else {
          setMember({
            uid: data.uid as string,
            displayName: data.displayName as string,
            photoURL: (data.photoURL as string) ?? undefined,
            roleId: data.roleId as WorkspaceMemberDoc["roleId"],
            permissionKeys: (data.permissionKeys as string[]) ?? [],
            status: data.status as WorkspaceMemberDoc["status"],
            joinedAt: tsToIso(data.joinedAt),
          });
        }
        setMemberLoading(false);
      },
      () => setMemberLoading(false),
    );
    return unsubscribe;
  }, [user, activeWorkspaceId]);

  const setActiveWorkspaceId = useCallback(
    (id: string) => {
      setActive(id);
      if (user) {
        window.localStorage.setItem(storageKey(user.uid), id);
        // Best-effort persistence of the preference; never blocks the UI.
        updateDoc(doc(getFirebase().db, "users", user.uid), {
          defaultWorkspaceId: id,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    },
    [user],
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId],
  );

  const can = useCallback(
    (permission: PermissionKey) => hasPermission(member, permission),
    [member],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      workspacesLoading,
      activeWorkspace,
      activeWorkspaceId,
      setActiveWorkspaceId,
      member,
      memberLoading,
      can,
    }),
    [workspaces, workspacesLoading, activeWorkspace, activeWorkspaceId, setActiveWorkspaceId, member, memberLoading, can],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}

/** Fetches the member list of the active workspace (one-shot). */
export async function fetchMembers(wsId: string): Promise<MemberRecord[]> {
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, "workspaces", wsId));
  if (!snap.exists()) return [];
  const membersSnap = await getDocs(collection(db, "workspaces", wsId, "members"));
  const members: MemberRecord[] = [];
  membersSnap.forEach((m) => {
    const data = m.data() as Record<string, unknown>;
    members.push({
      uid: m.id,
      displayName: (data.displayName as string) ?? m.id,
      photoURL: (data.photoURL as string) ?? undefined,
      roleId: data.roleId as WorkspaceMemberDoc["roleId"],
      permissionKeys: (data.permissionKeys as string[]) ?? [],
      status: data.status as WorkspaceMemberDoc["status"],
      joinedAt: tsToIso(data.joinedAt),
    });
  });
  return members;
}
