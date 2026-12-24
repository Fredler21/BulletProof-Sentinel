"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";
import { GoogleSignInButton } from "@/app/(auth)/_components/GoogleSignInButton";
import { AuthField } from "@/app/(auth)/_components/AuthField";
import {
  firebaseErrorMessage,
  nextFromLocation,
  sessionErrorMessage,
  startSession,
} from "@/lib/authClient";

type SignupMode = "open" | "allowlist" | "closed";

export default function SignupPage(): React.ReactElement {
  const router = useRouter();
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [mode, setMode] = useState<SignupMode | null>(null);
  const [bootstrap, setBootstrap] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { mode?: SignupMode; bootstrap?: boolean } | null) => {
        if (cancelled || !data?.mode) return;
        setMode(data.mode);
        setBootstrap(Boolean(data.bootstrap));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const closed = mode === "closed" && !bootstrap;

  async function onSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      if (name) {
        await updateProfile(cred.user, { displayName: name });
      }
      const idToken = await cred.user.getIdToken();
      const session = await startSession(idToken, true);
      if (!session.ok) {
        // The server refused the account; remove the orphaned Firebase user
        // so the address can be retried once an admin allows it.
        if (session.code === "signup_closed" || session.code === "email_not_allowed") {
          await cred.user.delete().catch(() => undefined);
        }
        await signOut(firebaseAuth).catch(() => undefined);
        setError(sessionErrorMessage(session.code));
        return;
      }
      router.replace(nextFromLocation());
      router.refresh();
    } catch (err) {
      setError(firebaseErrorMessage(err, "Sign-up failed."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="surface p-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-sentinel-faint">
          New operator
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-sentinel-fg">
          Create your account
        </h1>
        <p className="mt-1 text-sm text-sentinel-muted">
          {bootstrap
            ? "No operators exist yet. The first account becomes the Super Admin."
            : "Provision access to the Sentinel console."}
        </p>

        {closed && (
          <div className="mt-5 rounded-md border border-sev-medium/40 bg-sev-medium/10 px-3 py-2 text-xs text-sev-medium">
            Sign-ups are closed on this deployment. Ask a Super Admin to add your
            email to the access list, then sign in.
          </div>
        )}
        {mode === "allowlist" && (
          <div className="mt-5 rounded-md border border-sentinel-border bg-sentinel-bg px-3 py-2 text-xs text-sentinel-muted">
            Only pre-approved email addresses can create an account here.
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <AuthField label="Name" type="text" value={name} onChange={setName} disabled={closed} />
          <AuthField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            required
            disabled={closed}
          />
          <AuthField
            label="Password"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            required
            minLength={8}
            disabled={closed}
          />
          {error && (
            <p
              role="alert"
              className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading || closed}
            className="btn-primary w-full"
          >
            {loading ? "Creating…" : "Create account"}
          </button>
        </form>

        {!closed && (
          <>
            <div className="my-5 flex items-center gap-3 font-mono text-[11px] uppercase tracking-wide text-sentinel-faint">
              <span className="h-px flex-1 bg-sentinel-border" />
              or
              <span className="h-px flex-1 bg-sentinel-border" />
            </div>
            <GoogleSignInButton signup />
          </>
        )}
        <p className="mt-6 text-center text-xs text-sentinel-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-sentinel-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
