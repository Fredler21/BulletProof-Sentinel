import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { adminAuth } from "@/lib/firebase/admin";
import {
  SESSION_COOKIE_NAME,
  createSessionCookie,
} from "@/lib/server/session";
import { recordSecurityEvent } from "@/lib/server/events";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import {
  getUserRole,
  invalidateRole,
  isBootstrapEmail,
  noRolesAssignedYet,
} from "@/lib/server/roles";
import { isSignupOpen, isEmailAllowed, hasAllowlist } from "@/lib/server/signupPolicy";

export const dynamic = "force-dynamic";

interface SessionBody {
  idToken: string;
  signup?: boolean;
}

/**
 * Who may start a session:
 *  1. Emails on SENTINEL_ALLOWED_EMAILS, when that list is set.
 *  2. Otherwise, if SENTINEL_OPEN_SIGNUP=true, anyone with a Firebase account.
 *  3. Otherwise (the default) only users who already have a role document,
 *     the bootstrap super-admins, and the very first user of the deployment.
 */
async function isSignInPermitted(uid: string, email: string | null | undefined): Promise<boolean> {
  if (hasAllowlist()) return isEmailAllowed(email);
  if (isSignupOpen()) return true;
  if (isBootstrapEmail(email)) return true;
  if (await getUserRole(uid)) return true;
  return noRolesAssignedYet();
}

export async function POST(req: NextRequest): Promise<Response> {
  const ip = getRequestIp(req);
  const limit = checkRateLimit("auth:session", ip ?? "unknown", 10, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "too_many_attempts" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  let body: SessionBody;
  try {
    body = (await req.json()) as SessionBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!body.idToken || typeof body.idToken !== "string") {
    return NextResponse.json({ error: "missing_id_token" }, { status: 400 });
  }

  let decoded: { uid: string; email?: string };
  try {
    decoded = await adminAuth.verifyIdToken(body.idToken, true);
  } catch {
    void recordSecurityEvent({
      type: "auth.login.failure",
      severity: "medium",
      message: "Invalid Firebase ID token presented to session endpoint",
      ip,
      userAgent: getRequestUserAgent(req),
      route: "/api/auth/session",
    }).catch(() => {});
    return NextResponse.json({ error: "invalid_token" }, { status: 401 });
  }

  let permitted: boolean;
  try {
    permitted = await isSignInPermitted(decoded.uid, decoded.email);
  } catch {
    // Firestore unavailable: fail closed rather than let strangers in.
    return NextResponse.json({ error: "signin_unavailable" }, { status: 503 });
  }
  if (!permitted) {
    void recordSecurityEvent({
      type: "auth.login.failure",
      severity: "high",
      message: `Sign-in rejected (${hasAllowlist() ? "not on allowlist" : "signups closed"}): ${decoded.email ?? decoded.uid}`,
      ip,
      userAgent: getRequestUserAgent(req),
      route: "/api/auth/session",
      metadata: { email: decoded.email ?? null, uid: decoded.uid },
    }).catch(() => {});
    return NextResponse.json(
      { error: hasAllowlist() ? "email_not_allowed" : "signup_closed" },
      { status: 403 },
    );
  }

  const { cookie, expiresIn } = await createSessionCookie(body.idToken);

  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: cookie,
    maxAge: Math.floor(expiresIn / 1000),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });

  void recordSecurityEvent({
    type: body.signup ? "auth.signup" : "auth.login.success",
    severity: "low",
    message: body.signup
      ? `New account created: ${decoded.email ?? decoded.uid}`
      : `User signed in: ${decoded.email ?? decoded.uid}`,
    ip,
    userAgent: getRequestUserAgent(req),
    route: "/api/auth/session",
    ownerUid: decoded.uid,
  }).catch(() => {});

  return res;
}

/**
 * Sign out. Revokes the user's refresh tokens so the session cookie (and any
 * other session for that account) stops verifying immediately, instead of
 * staying valid for the rest of its five-day lifetime.
 */
export async function DELETE(): Promise<Response> {
  try {
    const store = await cookies();
    const session = store.get(SESSION_COOKIE_NAME)?.value;
    if (session) {
      const decoded = await adminAuth.verifySessionCookie(session, false);
      await adminAuth.revokeRefreshTokens(decoded.uid);
      invalidateRole(decoded.uid);
    }
  } catch {
    /* cookie already invalid; clearing it is enough */
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    maxAge: 0,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  return res;
}
