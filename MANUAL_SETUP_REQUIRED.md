# MANUAL SETUP REQUIRED — Owner Instructions

These are actions **only the owner can perform** in the Firebase Console or
GitHub settings (the coding agent has no console access and must not perform
operations that could enable billing). Each step lists platform, exact path,
value, why it matters, how to verify, and whether it is mandatory.

**Total time: ~15 minutes.** No payment method is required at any point.

---

## 1. Firebase Console — project `financeos-77240`

Console: <https://console.firebase.google.com/project/financeos-77240>

### 1.1 Enable Google sign-in — MANDATORY

1. Platform: Firebase Console.
2. Path: **Build → Authentication → Get started → Sign-in method**.
3. Provider: **Google** → toggle **Enable**.
4. Support email: select your Google account (e.g. `mr.capital82382@gmail.com`).
5. Save.
6. Why: the app's only sign-in method is Google (free tier, Spark compatible).
7. Verify: the Google row shows "Enabled" and a "Web SDK configuration" section
   exists (your existing web app config is already present).

### 1.2 Verify a Firestore database exists — MANDATORY

1. Path: **Build → Firestore Database**.
2. If a database already exists, confirm it is in **Native mode** (not
   Datastore mode). If none exists: click **Create database** → choose
   **Native mode** → pick a location (e.g. `asia-south1` for India) → Start.
3. Why: Firestore is the app's only database. Spark's free quota (1 GiB
   storage, 50k reads/20k writes per day) is sufficient for personal use.
4. Verify: the Firestore "Data" tab opens without an upgrade prompt.
5. **Never** click "Upgrade" / "Blaze" anywhere in this console.

### 1.3 Publish Firestore security rules — MANDATORY

The rules file [`firestore.rules`](firestore.rules) IS the security boundary.
Until it is published, **no data is protected**.

**Option A (console, easiest):**
1. Path: **Build → Firestore Database → Rules**.
2. Copy the entire contents of `firestore.rules` from this repository into the
   editor (replacing anything there).
3. Click **Publish**.

**Option B (CLI, repeatable):**
```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules --project financeos-77240
```
(Uses `.firebaserc` and `firebase.json` already in the repo.)

4. Why: default-deny rules enforce workspace membership, role permissions,
   immutability of posted transactions, append-only audit logs.
5. Verify: Rules tab shows the published rules with `rules_version = '2'`;
   the Rules "Playground" denies a read of `/workspaces/wsX/transactions/x`
   when unauthenticated.

### 1.4 Publish composite indexes — MANDATORY (some list views need them)

**Option A (CLI):** `firebase deploy --only firestore:indexes --project financeos-77240`

**Option B (console):** no need to pre-create — when you first open the
Transactions page with a filter, Firebase shows a console error containing a
direct link "Create index"; click it and wait for the index to build. The
definitions are in [`firestore.indexes.json`](firestore.indexes.json).

### 1.5 Authorized domains for the deployed site — MANDATORY once deployed

1. Path: **Build → Authentication → Settings → Authorized domains**.
2. Add the domain(s) where the app runs:
   - `sadamjoban.github.io` (GitHub Pages deployment), and
   - any custom domain you later attach.
3. Why: Firebase Auth refuses Google sign-in popups from unlisted domains.
4. Verify: opening the deployed app and clicking "Continue with Google" shows
   the Google account chooser (not an "unauthorized domain" error).

### 1.6 App Check (reCAPTCHA v3) — OPTIONAL (recommended, free)

1. Path: **Build → App Check → Apps → Register** your web app.
2. Provider: **reCAPTCHA v3** (free; register at <https://www.google.com/recaptcha/admin/create>)
   — create a v3 site key for your deployed domain.
3. Add the site key as repository **variable** `VITE_RECAPTCHA_CHECK_SITE_KEY`
   (GitHub → Settings → Secrets and variables → Actions → Variables) and rebuild.
4. Only **after** the deployed app is verified working, optionally turn on
   **Enforcement** for Firestore (start in "monitor" mode; enforcement may
   block preview/emulator usage).
5. Why: raises the bar against abuse from outside your frontend. Free tier.
6. Until then the app runs with App Check uninitialized (documented, safe).

### 1.7 Do NOT do

- Upgrade the project to Blaze / link a billing account.
- Deploy Cloud Functions, Cloud Run, App Hosting, or Storage buckets.
- Create a service-account key for the frontend (never needed).

---

## 2. GitHub — repository `SadamJoban/FinanceOS`

### 2.1 Repository visibility — MANDATORY for Pages hosting

- Path: **Settings → General → Danger Zone**.
- GitHub Pages on the **GitHub Free** plan requires a **public** repository.
- The coding agent does not change visibility. If the repo is private, either
  make it public or use an alternative free host you authorize.

### 2.2 Enable GitHub Pages via Actions — MANDATORY

1. Path: **Settings → Pages → Build and deployment → Source**.
2. Select: **GitHub Actions**.
3. Why: the `deploy.yml` workflow publishes the production build only after
   lint + tests + build pass.
4. Verify: after pushing to `main`, the **Actions** tab shows
   "Deploy to GitHub Pages" succeeding and the site URL appears in the
   Pages settings.

### 2.3 Repository variables for the build — RECOMMENDED

Path: **Settings → Secrets and variables → Actions → Variables tab**.
The workflow reads these variables (all are public client identifiers, not
secrets — if unset, the workflow uses the defaults committed in
`.env.example` for project `financeos-77240`):

| Variable                        | Value |
| ------------------------------- | ----- |
| `VITE_FIREBASE_API_KEY`         | `AIzaSyDJ6JPTFe5uvFaDiQG9pz_sg-STtIxOW_c` |
| `VITE_FIREBASE_AUTH_DOMAIN`     | `financeos-77240.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID`      | `financeos-77240` |
| `VITE_FIREBASE_STORAGE_BUCKET`  | `financeos-77240.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `705550472303` |
| `VITE_FIREBASE_APP_ID`          | `1:705550472303:web:878689f3358851b969299a` |
| `VITE_FIREBASE_MEASUREMENT_ID`  | `G-4PFL4S8ENW` |
| `VITE_BASE_PATH`                | `/FinanceOS/` |

### 2.4 Branch protection (optional)

- If you enable branch protection on `main`, allow GitHub Actions to deploy
  (Pages deployments use a bot token with `pages: write`).

---

## 3. Post-setup verification checklist

1. Open the deployed site → "Continue with Google" → sign-in succeeds.
2. Create a workspace → Dashboard appears.
3. Create an account → record income and an expense → balances update.
4. Transfer between two accounts → income/expense totals unchanged.
5. Refresh the page → session and data persist (Firestore + persistence).
6. Try opening the app in another browser with a different Google account →
   that account cannot see your workspace (rules deny cross-tenant reads).
7. Transactions page: reversing an entry creates a mirrored reversal record.

---

## 4. Local development (no console needed)

```bash
npm install
cp .env.example .env.local   # public client config already filled in
npm run dev                  # http://localhost:5173
npm test                     # 58 unit tests (accounting golden fixtures)
npm run build                # production build
```

Rules testing with the emulator (optional):
```bash
npx firebase-tools emulators:start --only firestore
VITE_USE_FIREBASE_EMULATORS=true npm run dev
```
