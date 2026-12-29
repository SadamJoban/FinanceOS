import { useState } from "react";
import { Navigate } from "react-router-dom";
import { LogIn } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { Button } from "@/components/common/Button";
import { ErrorState } from "@/components/common/States";
import { describeError } from "@/services/errors";
import { LogoMark } from "@/layouts/AppLayout";

export function SignInPage() {
  const { status, signIn } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "initializing") return null;
  if (status === "signed-in") return <Navigate to="/" replace />;

  async function handleSignIn() {
    setLoading(true);
    setError(null);
    try {
      await signIn();
    } catch (e) {
      const info = describeError(e);
      setError(`${info.title}: ${info.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="glass-card animate-scale-in p-8 text-center">
          <div className="mb-4 flex justify-center">
            <LogoMark />
          </div>
          <h1 className="text-xl font-bold text-text-primary">FinanceOS</h1>
          <p className="mt-1 text-sm text-text-muted">
            Secure multi-workspace finance management for personal, family and business use.
          </p>
          {error && (
            <div className="mt-4 text-left">
              <ErrorState title="Sign-in failed" message={error} />
            </div>
          )}
          <Button className="mt-6 w-full" size="lg" loading={loading} onClick={() => void handleSignIn()}>
            <LogIn size={17} />
            Continue with Google
          </Button>
          <p className="mt-4 text-[11px] leading-relaxed text-text-muted">
            Your data is protected by Firebase Authentication and workspace-scoped security rules.
          </p>
        </div>
      </div>
    </div>
  );
}
