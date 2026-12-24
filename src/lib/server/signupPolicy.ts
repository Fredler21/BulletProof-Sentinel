/**
 * Sign-in / sign-up policy, driven by environment:
 *
 *  SENTINEL_ALLOWED_EMAILS  comma separated allowlist. When set, only these
 *                           addresses can sign in or sign up.
 *  SENTINEL_OPEN_SIGNUP     "true" lets anyone with a Firebase account in.
 *
 * With neither set (the default) signups are closed: existing users, the
 * bootstrap super-admins and the first user of a fresh deployment can sign
 * in, everyone else is rejected before a session is issued.
 */
const ALLOWED_EMAILS = (process.env.SENTINEL_ALLOWED_EMAILS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export function hasAllowlist(): boolean {
  return ALLOWED_EMAILS.length > 0;
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  if (!hasAllowlist()) return true;
  if (!email) return false;
  return ALLOWED_EMAILS.includes(email.toLowerCase());
}

export function isSignupOpen(): boolean {
  return (process.env.SENTINEL_OPEN_SIGNUP ?? "").toLowerCase() === "true";
}

/** What the signup page should tell visitors. */
export function signupMode(): "open" | "allowlist" | "closed" {
  if (hasAllowlist()) return "allowlist";
  if (isSignupOpen()) return "open";
  return "closed";
}
