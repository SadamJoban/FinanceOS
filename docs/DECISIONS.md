# Architecture Decision Records — FinanceOS

Recorded decisions, their context, and consequences. The master execution
prompt and uploaded blueprint specs govern this project; where they conflict,
the safer, free-compatible option wins and is documented here.

---

## ADR-001: Client-only architecture under Firebase Spark (no Cloud Functions)

**Context.** The master prompt forbids Cloud Functions, Cloud Run, Storage,
and any paid service. The blueprint specs (02 §14–15) assume trusted server
logic for posting transactions, memberships, idempotency and audit.

**Decision.** Implement a **frontend-only** architecture:

- Firestore **Security Rules are the real authorization boundary** (membership
  + permission snapshot read by rules, default deny).
- Financial writes happen from the client through a **repository layer** using
  **atomic Firestore batches** (transaction + idempotency marker + audit event
  commit together or not at all).
- The accounting engine (`src/domain`) is pure, validated TypeScript —
  calculations are deterministic and fully unit-tested.

**Consequences / honest limitations (documented, not hidden):**
- Rules cannot verify that `classification` numbers match `lines` for a new
  transaction — a malicious *authenticated member* with `transactions.create`
  could write inconsistent metadata (they cannot read others' data, exceed
  field/amount bounds, edit or delete records, or touch other workspaces).
  Mitigation: bounded field validation in rules + every mutation is audited
  (actor-bound, append-only) + reversals are rules-verified.
- "Last owner cannot be removed" cannot be counted server-side; rules protect
  OWNER docs from *removal by non-owners* and from role edits by non-owners,
  and the UI warns. A lone owner demoting themselves is technically possible.
- Audit events are client-written (actor-bound by rules). A sophisticated
  attacker with the member's own credentials could omit an audit event when
  writing directly via API — every *batched* mutation the app performs
  includes one, and events cannot be altered/deleted by anyone.

## ADR-002: Permission snapshots on member documents (spec 02 §12.4 Option A)

`workspaces/{ws}/members/{uid}` stores `roleId` + `permissionKeys[]`.
Rules read that single document (cached per evaluation) — no extra gets.
Users cannot edit their own role/permissions (rules constrain update fields);
OWNER-ness can only be changed by an OWNER. Roles: OWNER/ADMIN/ACCOUNTANT/
MANAGER/STAFF/VIEWER (see `src/types/security.ts`).

## ADR-003: Immutable posted ledger; corrections via reversals

Transactions are created already `posted` and rules reject **any** update or
delete (drafts deferred to a later release). Corrections post a `reversal`
transaction whose lines mirror the original; rules verify the referenced
original exists, is posted, and is not itself a reversal. Balances and
summaries therefore net correctly while history is preserved.

## ADR-004: Idempotency via key documents in the same batch

Each posting carries a client-generated `idempotencyKey`; a document at
`workspaces/{ws}/idempotency/{key}` is written **in the same batch**. Replays
fail because create-on-existing is denied (update/delete also forbidden).
Network retries reuse the key; new intents get fresh keys (dialog-scoped).

## ADR-005: Money = integer minor units (paise); no floating point

All authoritative amounts are integers. User text parsing is exact string
math (`parseAmountToMinor`), display via `Intl.NumberFormat` with Indian
grouping for INR (`₹1,00,000.00`). Zero-decimal currencies reject fractions.
The engine is currency-agnostic; the workspace owns its ISO 4217 currency.

## ADR-006: Classification semantics are internal; labels are user data

Transaction `type`/movement `role` are stable internal identifiers. Category
docs are user-editable display labels, **archive-only** (no delete) so
historical transactions never break. Net worth groups by account kind; each
account has exactly one kind, preventing double-counting by construction.

## ADR-007: Storage-free document/backup strategy

No Firebase Storage (forbidden on Spark). Exports are client-side downloads
(CSV/JSON). No cloud file vault in Release 1 (documented limitation).

## ADR-008: Invitations without a server

Inviters create `invitations/{inviteId}` (unguessable id) with role +
pre-computed permission snapshot; the invitee accepts via their personal
link; rules verify the copied membership fields match the invitation exactly.
Trust model: possession of the unguessable invitation id authorizes reading a
pending invitation and accepting it as the signed-in user (inviters share the
link privately; invites are revocable). Documented trade-off of the
serverless constraint.

## ADR-009: Owner-authorized editable ledger (amends ADR-003)

**Context.** ADR-003 made posted transactions fully immutable (reversals
only). The product owner explicitly requested direct editing, deletion of
entries, and deletion of accounts/workspaces.

**Decision (owner-authorized).** The ledger now supports:

- **Edit** — `transactions.update` permitted for `transactions.post` holders
  (OWNER/ADMIN/ACCOUNTANT). Identity/provenance fields are immutable by
  rules (type, status, createdBy, createdAt, idempotencyKey, reversalOf);
  content fields (date, note, category, lines, classification) are editable
  and re-validated. Reversal entries stay immutable. The app writes an
  append-only audit event in the same atomic batch as every edit.
- **Delete** — entries, accounts, categories, budgets can be deleted by
  permission holders; each delete is audited atomically. Historical entries
  referencing a deleted account/category keep their ids (never re-linked).
- **Workspace deletion** — OWNER-only full cascade (all subcollections
  deleted in batches, profile link cleaned). Audit/idempotency delete is
  reserved to the OWNER solely to make the cascade possible — consistent
  with the owner already being able to delete the workspace whole.

**Consequence.** Financial integrity for *normal* usage is preserved
(engine-validated edits, audited deletes); a malicious privileged member
could edit amounts they are authorized to manage — an accepted,
owner-directed trade-off of the serverless architecture (documented in
ADR-001). The audit log remains append-only evidence.
