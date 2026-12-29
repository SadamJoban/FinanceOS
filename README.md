# FinanceOS

**Multi-tenant personal, family & business finance management SaaS — built on
a zero-cost Firebase Spark architecture.**

FinanceOS gives every user isolated workspaces with a complete financial
ledger: accounts, income/expense/transfer/refund flows, loans, credit cards,
investments, budgets, reports, audit history and data export — all protected
by Firestore Security Rules (the real security boundary) and Google
Authentication.

## Highlights

- 💰 **Accounting-grade correctness** — integer paise only (no floats),
  transfers never inflate income/expense, loan principal vs interest
  separated, credit-card bill payments never double-count, refunds are
  contra-expense, posted records are immutable (corrections via reversals).
- 🔐 **Security boundary in rules** — default-deny Firestore rules with
  per-workspace membership, role/permission snapshots (6 roles), append-only
  actor-bound audit logs, atomic idempotency keys.
- 🧪 **58 unit tests** encoding the spec's golden accounting fixtures.
- 🎨 **Liquid Glass & Emerald** design system, responsive, reduced-motion
  aware, tabular-numeral data typography.
- 🆓 **Zero paid services** — Firebase Spark, GitHub Pages, open-source libs.

## Quick start

```bash
npm install
cp .env.example .env.local   # public Firebase client config (pre-filled)
npm run dev                  # http://localhost:5173
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm test` | Vitest unit tests (money + accounting + reporting) |
| `npm run lint` | ESLint (zero-warning policy) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Production build (GitHub Pages base path) |

## Architecture

```
src/
  domain/      pure money + accounting + reporting (no Firebase/UI)
  types/       financial + security domain types
  lib/         firebase init (modular SDK, App Check seam), labels
  services/    auth, error mapping, Firestore↔domain mappers
  repositories/ atomic batched writes + idempotency + audit
  app/         providers (auth, workspace), router
  layouts/     app shell (sidebar, mobile nav, workspace switcher)
  features/    auth, workspaces, dashboard, accounts, transactions,
               budgets, reports, settings
  components/  design-system primitives
firestore.rules        the security boundary (default deny)
firestore.indexes.json composite indexes
```

**Data model** (tenant-scoped): `workspaces/{ws}/members|accounts|transactions|
categories|budgets|idempotency|auditLogs|invitations|...` plus `users/{uid}`.

Key invariant: **balances and reports are always derived from the ledger** —
accounts never store duplicate balances, and every financial mutation is one
atomic batch (transaction + idempotency marker + audit event).

## Documentation

- [`MANUAL_SETUP_REQUIRED.md`](MANUAL_SETUP_REQUIRED.md) — exact owner steps
  (enable Google sign-in, publish rules, indexes, authorized domains, Pages).
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — architecture decision records,
  including the honest limitations of the serverless security model.
- [`PROJECT_PROGRESS.md`](PROJECT_PROGRESS.md) — phase status, test results,
  known limitations.

## Security notes

- Firebase web config in `.env.example` is **public client identification**,
  not a secret; authorization lives in Firestore rules + Auth.
- Never commit `.env.local`, service-account keys, or user data.
- No Cloud Functions / Cloud Run / Storage / billing — by policy.
