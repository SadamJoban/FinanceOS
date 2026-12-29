/**
 * Security & tenancy domain types: roles, permission keys, membership.
 *
 * PERMISSION MODEL (spec 02 §12.4, Option A): a bounded snapshot of
 * `permissionKeys` + `roleId` is stored on each `members/{uid}` document.
 * Firestore Security Rules read the membership doc directly (single get(),
 * cached per evaluation) — the ONLY authorization boundary in this
 * Spark-compatible, client-only architecture. UI checks are convenience only.
 */

export type RoleId = "OWNER" | "ADMIN" | "ACCOUNTANT" | "MANAGER" | "STAFF" | "VIEWER";

export const PERMISSION_KEYS = [
  "workspace.manage",
  "workspace.delete",
  "members.read",
  "members.invite",
  "members.remove",
  "roles.manage",
  "transactions.read",
  "transactions.create",
  "transactions.post",
  "transactions.reverse",
  "accounts.read",
  "accounts.manage",
  "categories.read",
  "categories.manage",
  "budgets.read",
  "budgets.manage",
  "reports.read",
  "reports.export",
  "audit.read",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const READ_ONLY: PermissionKey[] = [
  "members.read",
  "transactions.read",
  "accounts.read",
  "categories.read",
  "budgets.read",
  "reports.read",
];

/** Role → permission snapshot. ORDER MATTERS: OWNER must stay first (last-owner protection). */
export const ROLE_PERMISSIONS: Readonly<Record<RoleId, PermissionKey[]>> = {
  OWNER: [...PERMISSION_KEYS],
  ADMIN: PERMISSION_KEYS.filter((p) => p !== "workspace.delete"),
  ACCOUNTANT: [
    "members.read",
    "transactions.read",
    "transactions.create",
    "transactions.post",
    "transactions.reverse",
    "accounts.read",
    "accounts.manage",
    "categories.read",
    "categories.manage",
    "budgets.read",
    "budgets.manage",
    "reports.read",
    "reports.export",
  ],
  MANAGER: [
    "members.read",
    "transactions.read",
    "transactions.create",
    "transactions.post",
    "accounts.read",
    "accounts.manage",
    "categories.read",
    "categories.manage",
    "budgets.read",
    "budgets.manage",
    "reports.read",
  ],
  STAFF: [
    "members.read",
    "transactions.read",
    "transactions.create",
    "accounts.read",
    "categories.read",
    "budgets.read",
    "reports.read",
  ],
  VIEWER: [...READ_ONLY],
};

export const ROLE_IDS: readonly RoleId[] = ["OWNER", "ADMIN", "ACCOUNTANT", "MANAGER", "STAFF", "VIEWER"];

export function isRoleId(value: string): value is RoleId {
  return (ROLE_IDS as readonly string[]).includes(value);
}

export function permissionsForRole(role: RoleId): PermissionKey[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function hasPermission(
  member: { permissionKeys?: string[] } | undefined | null,
  permission: PermissionKey,
): boolean {
  return !!member?.permissionKeys?.includes(permission);
}

export const ROLE_LABELS: Readonly<Record<RoleId, string>> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  ACCOUNTANT: "Accountant",
  MANAGER: "Manager",
  STAFF: "Staff",
  VIEWER: "Viewer",
};

/** Membership doc stored at workspaces/{wsId}/members/{uid}. */
export interface WorkspaceMemberDoc {
  uid: string;
  displayName: string;
  photoURL?: string;
  roleId: RoleId;
  permissionKeys: PermissionKey[];
  status: "active" | "invited" | "disabled";
  inviteId?: string;
  joinedAt: string;
  createdBy: string;
  createdAt: string;
  lastSeenAt?: string;
}

/** Workspace doc stored at workspaces/{wsId}. */
export interface WorkspaceDoc {
  id: string;
  name: string;
  ownerId: string;
  currency: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  memberCount?: number;
}

/** users/{uid} profile doc. */
export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  defaultWorkspaceId?: string;
  workspaceIds: string[];
  preferences?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}
