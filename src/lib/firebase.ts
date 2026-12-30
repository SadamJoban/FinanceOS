/**
 * Firebase client initialization (modular Web SDK).
 *
 * SECURITY NOTES:
 * - These config values are public client-side identifiers, NOT secrets.
 *   Actual authorization is enforced by Firestore Security Rules.
 * - Firebase Storage is deliberately NOT initialized: it is not permitted
 *   under the Spark plan (zero-cost policy).
 * - App Check uses free reCAPTCHA v3 when a site key is configured; it is
 *   skipped in dev so local development works without registration.
 */

import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, initializeFirestore, type Firestore } from "firebase/firestore";
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from "firebase/app-check";

export class FirebaseConfigError extends Error {
  constructor(missingVars: string[]) {
    super(
      `Missing Firebase configuration: ${missingVars.join(", ")}. ` +
        "Copy .env.example to .env.local and provide the financeos-77240 web config values.",
    );
    this.name = "FirebaseConfigError";
  }
}

export interface FirebaseContext {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  appCheck?: AppCheck;
}

let context: FirebaseContext | null = null;

function requireEnv(name: string): string {
  const value = (import.meta.env as Record<string, string | undefined>)[name];
  if (!value) throw new FirebaseConfigError([name]);
  return value;
}

export function getFirebase(): FirebaseContext {
  if (context) return context;

  // Validate configuration up front so misconfiguration fails fast and clearly.
  const requiredNames: string[] = [
    "VITE_FIREBASE_API_KEY",
    "VITE_FIREBASE_AUTH_DOMAIN",
    "VITE_FIREBASE_PROJECT_ID",
    "VITE_FIREBASE_APP_ID",
  ];
  const missing = requiredNames.filter((n) => !import.meta.env[n as keyof ImportMetaEnv]);
  if (missing.length > 0) throw new FirebaseConfigError(missing);

  const app = initializeApp({
    apiKey: requireEnv("VITE_FIREBASE_API_KEY"),
    authDomain: requireEnv("VITE_FIREBASE_AUTH_DOMAIN"),
    projectId: requireEnv("VITE_FIREBASE_PROJECT_ID"),
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: requireEnv("VITE_FIREBASE_APP_ID"),
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  });

  const auth = getAuth(app);
  // ignoreUndefinedProperties: optional fields left empty (note, categoryId…)
  // are `undefined` in JS; Firestore must OMIT them instead of throwing.
  // Rules guard with !('field' in data), so omission is the correct semantics.
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

  // Local emulator support for rules/integration testing (never in production).
  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }

  // App Check: free reCAPTCHA v3 provider. Enabled only when the owner has
  // registered a site key (see MANUAL_SETUP_REQUIRED.md). Without a key we
  // skip initialization so the app runs in unenforced mode.
  let appCheck: AppCheck | undefined;
  const siteKey = import.meta.env.VITE_RECAPTCHA_CHECK_SITE_KEY;
  if (siteKey) {
    if (import.meta.env.DEV && import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN) {
      (globalThis as Record<string, unknown>).FIREBASE_APP_CHECK_DEBUG_TOKEN =
        import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN;
    }
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  context = { app, auth, db, appCheck };
  return context;
}

/** Test seam: resets the memoized context (used only by tests). */
export function resetFirebaseForTests(): void {
  context = null;
}
