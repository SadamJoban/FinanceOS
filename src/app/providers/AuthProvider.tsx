import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ensureUserProfile,
  observeAuth,
  signInWithGoogle,
  signOut as authSignOut,
  type AppUser,
} from "@/services/auth.service";
import type { UserProfileDoc } from "@/types/security";
import { FirebaseConfigError } from "@/lib/firebase";

export type AuthStatus = "initializing" | "signed-out" | "signed-in";

interface AuthContextValue {
  status: AuthStatus;
  user: AppUser | null;
  profile: UserProfileDoc | null;
  configError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("initializing");
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;
    try {
      unsubscribe = observeAuth((nextUser) => {
        setUser(nextUser);
        if (!nextUser) {
          setProfile(null);
          setStatus("signed-out");
          return;
        }
        // Keep the session status while loading the profile.
        ensureUserProfile(nextUser)
          .then((p) => {
            if (!active) return;
            setProfile(p);
            setStatus("signed-in");
          })
          .catch((error) => {
            if (!active) return;
            // Profile bootstrap failure must not fake a working session.
            setProfile(null);
            setStatus("signed-in");
            console.error("Profile bootstrap failed", error);
          });
      });
    } catch (error) {
      if (error instanceof FirebaseConfigError) {
        setConfigError(error.message);
        setStatus("signed-out");
      } else {
        throw error;
      }
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      profile,
      configError,
      signIn: signInWithGoogle,
      signOut: async () => {
        await authSignOut();
        setProfile(null);
      },
    }),
    [status, user, profile, configError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
