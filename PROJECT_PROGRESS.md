# PROJECT PROGRESS — FinanceOS

_Last updated: 2026-12-29 (Release 1 MVP milestone)_

## Completed phases

| Phase | Status | Notes |
| --- | --- | --- |
| 1. Repository & requirement audit | ✅ Done | All 6 uploaded specs analyzed; conflicts resolved (ADR-001) |
| 2. System architecture | ✅ Done | Tenancy model, collections, rules policy, ADRs 1–8 |
| 3. Project foundation | ✅ Done | Vite + React 18 + TS strict + Tailwind tokens + routing + error mapping |
| 4. Design system & frontend | ✅ Done | Liquid Glass & Emerald tokens, primitives, layouts, all pages |
| 5. Firebase integration | ✅ Done (code) | Auth service, repositories, rules, indexes, App Check seam |
| 6. Financial modules (R1 scope) | ✅ Done | Accounts, transactions (income/expense/transfer/refund), categories, budgets, dashboard, reports, audit, export |
| 7. Integration | ✅ Done | Forms→repos→Firestore wired; TanStack Query; live subscriptions |
| 8. Quality assurance | ✅ Done | 58 unit tests incl. golden fixtures; lint clean; typecheck clean; production build passes |
| 9. GitHub delivery | ✅ Done | Committed & pushed to `arena/8b80abeb-financeos`; Pages workflow added (activation = owner step) |

## Implemented modules

- **Domain (pure, unit-tested):** money (integer paise, ISO 4217, en-IN
  formatting), accounting engine (movement lines, classification, balances,
  cash-flow/category/net-worth summaries, reversals, sufficiency guards),
  reporting (monthly buckets, CSV export).
- **Security:** `firestore.rules` (default-deny; membership permission
  snapshots; immutable posted ledger; actor-bound append-only audit;
  idempotency docs; invitation acceptance), permission model
  (OWNER/ADMIN/ACCOUNTANT/MANAGER/STAFF/VIEWER).
- **Services:** Google auth (popup→redirect fallback, profile bootstrap),
  Firestore↔domain mappers, user-facing error mapping.
- **Repositories:** workspace (atomic creation batch), account
  (archive-only), transaction (atomic batch: entry + idempotency + audit;
  reversals), category (seeded defaults), budget (monthly upsert).
- **UI:** sign-in, onboarding, dashboard (net worth, cash, month flow,
  6-month trend, recent activity), accounts (grouped by cash/asset/liability),
  transactions (filters, 4 posting dialogs, reversals), budgets (per-month,
  progress vs actual), reports (trend, category pie, CSV export), settings
  (workspace, role/permission display, members, categories, audit log, JSON
  backup), toasts, empty/error/loading states, responsive sidebar + mobile
  bottom nav.

## Test results

- `npm test` → **58 passed** (money 25, accounting golden fixtures 26,
  reporting 7). Fixtures cover spec §43: F001, F002, F003, F004, F014, F018
  plus refunds, reversals, investments, assets, loans, statuses, validation.
- `npm run lint` → 0 errors, 0 warnings.
- `npm run typecheck` → clean (strict TS).
- `npm run build` → production build succeeds (~344 kB gzip total, split
  vendor/firebase/charts chunks).

## Firebase configuration status

- Project `financeos-77240` reused (no duplicate created).
- Web config committed as `.env.example` (public client identifiers only).
- App Check code path ready; requires owner-registered reCAPTCHA v3 key (optional).
- **Owner actions pending:** see [`MANUAL_SETUP_REQUIRED.md`](MANUAL_SETUP_REQUIRED.md)
  — enable Google provider, verify Firestore, **publish rules** (mandatory),
  publish indexes, authorized domains, Pages source, repo variables.

## Owner-directed update (Dec 30, 2026)

- Fixed: rules line-validation bug that denied every transaction create
  ("Not permitted" everywhere); fixed budget upsert overwriting createdAt.
- New: edit any entry (type fixed, values editable, audited), delete
  entries/accounts/categories/budgets (audited), full workspace deletion
  (owner, typed confirmation, cascade).
- Reports/transactions/dashboard/budgets now update live with zero manual
  index setup (all queries use automatic single-field indexes).
- ADR-009 records the owner-authorized editable-ledger model.

## Known limitations (Spark plan / client-only architecture)

1. No server trust: rules-boundary limits documented in `docs/DECISIONS.md` ADR-001.
2. Draft transactions not yet enabled (created-posted model); defer until needed.
3. No background recurring transactions (Spark has no schedulers) — future
   release posts due items on manual confirmation.
4. Document vault is local-only (IndexedDB) if enabled later; no cloud sync.
5. Balance derivation fetches recent transactions (bounded 500–2000) — very
   large workspaces may need pagination improvements.
6. Emulator-based rules unit tests (`tests/rules`) are scaffolded but not yet
   authored — cross-tenant denial is enforced by rules and covered by the
   manual checklist; automating it is next on the QA list.

## GitHub status

- Branch: `arena/8b80abeb-financeos` (all work committed & pushed).
- Workflow: `.github/workflows/deploy.yml` (lint → typecheck → test → build →
  Pages deploy) activates once the owner selects "GitHub Actions" as the
  Pages source.
