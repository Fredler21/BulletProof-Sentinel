"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";
import { GoogleSignInButton } from "@/app/(auth)/_components/GoogleSignInButton";
import { AuthField } from "@/app/(auth)/_components/AuthField";
import {
  firebaseErrorMessage,
  isPasswordFailure,
  nextFromLocation,
  reportSignInFailure,
  sessionErrorMessage,
  startSession,
} from "@/lib/authClient";

export default function LoginPage(): React.ReactElement {
  const router = useRouter();
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
      const idToken = await cred.user.getIdToken();
      const session = await startSession(idToken, false);
      if (!session.ok) {
        await signOut(firebaseAuth).catch(() => undefined);
        setError(sessionErrorMessage(session.code));
        return;
      }
      const next = nextFromLocation();
      router.replace(next);
      router.refresh();
    } catch (err) {
      if (isPasswordFailure(err)) void reportSignInFailure();
      setError(firebaseErrorMessage(err, "Sign-in failed."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="surface p-8">
        <p className="text-[12px] font-medium text-sentinel-muted">
          Operator access
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-sentinel-fg">
          Sign in to Sentinel
        </h1>
        <p className="mt-1 text-sm text-sentinel-muted">
          Access the security operations console.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <AuthField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            required
          />
          <AuthField
            label="Password"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            required
          />
          {error && (
            <p
              role="alert"
              className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical"
            >
              {error}
            </p>
          )}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[12px] text-sentinel-faint">
          <span className="h-px flex-1 bg-sentinel-border" />
          or
          <span className="h-px flex-1 bg-sentinel-border" />
        </div>
        <GoogleSignInButton />
        <p className="mt-6 text-center text-xs text-sentinel-muted">
          No account?{" "}
          <Link href="/signup" className="font-medium text-sentinel-accent hover:underline">
            Request access
          </Link>
        </p>
      </div>
    </div>
  );
}
