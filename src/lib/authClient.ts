/**
 * Small helpers shared by the login, signup and Google sign-in forms.
 * Client-safe: no server imports.
 */

/** Only allow redirects back into the dashboard (never to another origin). */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  if (!raw.startsWith("/dashboard")) return "/dashboard";
  if (raw.startsWith("//") || raw.includes("\\") || raw.includes("\n")) {
    return "/dashboard";
  }
  return raw;
}

/** Reads ?next= from the current URL (set by the middleware redirect). */
export function nextFromLocation(): string {
  if (typeof window === "undefined") return "/dashboard";
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

export interface SessionResult {
  ok: boolean;
  code: string | null;
}

/** Exchanges a Firebase ID token for the HTTP-only session cookie. */
export async function startSession(
  idToken: string,
  signup: boolean,
): Promise<SessionResult> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken, signup }),
  });
  if (res.ok) return { ok: true, code: null };
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, code: data.error ?? `http_${res.status}` };
}

export function sessionErrorMessage(code: string | null): string {
  switch (code) {
    case "signup_closed":
      return "Sign-ups are closed on this deployment. Ask a Super Admin to add you.";
    case "email_not_allowed":
      return "This email address is not on the access list for this deployment.";
    case "too_many_attempts":
      return "Too many attempts. Wait a minute and try again.";
    case "signin_unavailable":
      return "Sign-in is temporarily unavailable. Try again shortly.";
    case "invalid_token":
      return "Your sign-in could not be verified. Try again.";
    default:
      return "Failed to start a session.";
  }
}

/** Turns Firebase Auth error codes into something a person can act on. */
export function firebaseErrorMessage(err: unknown, fallback: string): string {
  const code =
    typeof err === "object" && err && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Try again later or reset your password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Sign in instead.";
    case "auth/weak-password":
      return "Choose a password with at least 8 characters.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/popup-closed-by-user":
      return "The Google sign-in window was closed before finishing.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return err instanceof Error && err.message && !code ? err.message : fallback;
  }
}

const PASSWORD_FAILURE_CODES = [
  "auth/invalid-credential",
  "auth/wrong-password",
  "auth/user-not-found",
  "auth/too-many-requests",
];

/** True when Firebase rejected the email or password itself. */
export function isPasswordFailure(err: unknown): boolean {
  const code =
    typeof err === "object" && err && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  return PASSWORD_FAILURE_CODES.includes(code);
}

/** Tells the server a sign in failed so it counts toward brute force. Never throws. */
export async function reportSignInFailure(): Promise<void> {
  try {
    await fetch("/api/auth/failure", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      keepalive: true,
    });
  } catch {
    // Reporting is best effort.
  }
}
