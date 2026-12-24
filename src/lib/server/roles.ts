import { adminDb } from "@/lib/firebase/admin";
import { getCached, invalidate, setCached } from "@/lib/server/cache";
import { isQuotaError, markQuotaExceeded } from "@/lib/server/quotaGuard";
import { getSessionUser, requireSessionUser } from "@/lib/server/session";
import type { SessionUser, UserRole, UserRoleDoc } from "@/lib/types";

const COL = "user_roles";

// Short TTL: a promotion made on another serverless instance becomes visible
// within a minute. Only *found* documents are cached — never a miss — so a
// freshly created role can't be shadowed by a stale null.
const ROLE_CACHE_TTL_MS = 60_000;

const BOOTSTRAP_EMAILS = (process.env.SENTINEL_SUPER_ADMINS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const RANK: Record<UserRole, number> = {
  viewer: 0,
  "it-admin": 1,
  "security-analyst": 2,
  "super-admin": 3,
};

export const VALID_ROLES: ReadonlyArray<UserRole> = [
  "viewer",
  "it-admin",
  "security-analyst",
  "super-admin",
];

export function isValidRole(value: unknown): value is UserRole {
  return typeof value === "string" && (VALID_ROLES as string[]).includes(value);
}

export function isBootstrapEmail(email: string | null | undefined): boolean {
  return !!email && BOOTSTRAP_EMAILS.includes(email.toLowerCase());
}

function cacheKey(uid: string): string {
  return `role:${uid}`;
}

export function invalidateRole(uid: string): void {
  invalidate(cacheKey(uid));
}

/** Read a user's role document. Hits are cached briefly; misses are not. */
export async function getUserRole(uid: string): Promise<UserRoleDoc | null> {
  const hit = getCached<UserRoleDoc>(cacheKey(uid));
  if (hit) return hit;
  const snap = await adminDb.collection(COL).doc(uid).get();
  const doc = (snap.data() as UserRoleDoc | undefined) ?? null;
  if (doc) setCached(cacheKey(uid), doc, ROLE_CACHE_TTL_MS);
  return doc;
}

/** True when nobody has a role document yet (fresh deployment). */
export async function noRolesAssignedYet(): Promise<boolean> {
  const any = await adminDb.collection(COL).limit(1).get();
  return any.empty;
}

function fallbackRole(user: SessionUser): UserRoleDoc {
  return {
    uid: user.uid,
    email: user.email,
    role: isBootstrapEmail(user.email) ? "super-admin" : "viewer",
    assignedByUid: null,
    updatedAt: Date.now(),
  };
}

/**
 * Returns the caller's role, creating the document on first sight.
 *
 * - Emails listed in SENTINEL_SUPER_ADMINS are always super-admin (and are
 *   promoted if an older document says otherwise). This is the recovery path
 *   if the only admin locks themselves out.
 * - Otherwise the very first user of a deployment becomes super-admin and
 *   everyone after that starts as viewer.
 * - The document is only written when it does not exist yet, so a later
 *   promotion is never overwritten by the user's own requests.
 */
export async function ensureRoleForUser(
  user: SessionUser,
): Promise<UserRoleDoc> {
  try {
    const existing = await getUserRole(user.uid);
    const bootstrap = isBootstrapEmail(user.email);

    if (existing) {
      if (bootstrap && existing.role !== "super-admin") {
        await setRole(user.uid, "super-admin", "system:bootstrap", user.email);
        return { ...existing, role: "super-admin", updatedAt: Date.now() };
      }
      if (!existing.email && user.email) {
        // Backfill the email for the Roles page; best effort.
        void adminDb
          .collection(COL)
          .doc(user.uid)
          .set({ email: user.email }, { merge: true })
          .catch(() => {});
      }
      return existing;
    }

    let role: UserRole = "viewer";
    if (bootstrap || (await noRolesAssignedYet())) role = "super-admin";

    const doc: UserRoleDoc = {
      uid: user.uid,
      email: user.email,
      role,
      assignedByUid: null,
      updatedAt: Date.now(),
    };
    await adminDb.collection(COL).doc(user.uid).set(doc, { merge: true });
    setCached(cacheKey(user.uid), doc, ROLE_CACHE_TTL_MS);
    return doc;
  } catch (err) {
    if (isQuotaError(err)) markQuotaExceeded();
    // Never block dashboard rendering on a quota / Firestore failure, but do
    // not cache the fallback either.
    return fallbackRole(user);
  }
}

export async function getCurrentRole(): Promise<UserRoleDoc | null> {
  const user = await getSessionUser();
  if (!user) return null;
  return ensureRoleForUser(user);
}

export function hasRole(role: UserRole, min: UserRole): boolean {
  return RANK[role] >= RANK[min];
}

export async function requireRole(min: UserRole): Promise<UserRoleDoc> {
  const user = await requireSessionUser();
  const r = await ensureRoleForUser(user);
  if (!hasRole(r.role, min)) {
    throw new Error("FORBIDDEN");
  }
  return r;
}

/**
 * Like requireRole, but also returns the session user (needed when a handler
 * both gates on role and uses the caller's identity, e.g. alert assignment).
 * Verifies the session only once.
 */
export async function requireRoleWithUser(
  min: UserRole,
): Promise<{ user: SessionUser; role: UserRoleDoc }> {
  const user = await requireSessionUser();
  const role = await ensureRoleForUser(user);
  if (!hasRole(role.role, min)) {
    throw new Error("FORBIDDEN");
  }
  return { user, role };
}

/**
 * Maps a requireRole/requireRoleWithUser rejection to an HTTP status:
 * 403 for an authenticated-but-under-privileged caller, 401 otherwise.
 */
export function roleGateStatus(err: unknown): 401 | 403 {
  return err instanceof Error && err.message === "FORBIDDEN" ? 403 : 401;
}

/** Minimum role allowed to perform defensive response actions. */
export const RESPONDER_MIN_ROLE: UserRole = "it-admin";

/** True if the role may perform defensive writes (block IPs, triage alerts). */
export function canRespond(role: UserRole): boolean {
  return hasRole(role, RESPONDER_MIN_ROLE);
}

/**
 * Convenience for server components: does the current session's role permit
 * defensive response actions? Used to hide write controls from viewers.
 */
export async function currentUserCanRespond(): Promise<boolean> {
  const role = await getCurrentRole();
  return !!role && canRespond(role.role);
}

export async function listAllRoles(): Promise<UserRoleDoc[]> {
  // Safety bound against unbounded reads on the user_roles collection.
  const snap = await adminDb.collection(COL).limit(1000).get();
  return snap.docs
    .map((d) => d.data() as UserRoleDoc)
    .sort((a, b) => RANK[b.role] - RANK[a.role] || a.updatedAt - b.updatedAt);
}

export async function setRole(
  targetUid: string,
  role: UserRole,
  assignedByUid: string,
  email?: string | null,
): Promise<void> {
  const patch: Partial<UserRoleDoc> = {
    uid: targetUid,
    role,
    assignedByUid,
    updatedAt: Date.now(),
  };
  // Only touch the email when the caller actually knows it; a null here would
  // blank the column on the Roles page.
  if (email) patch.email = email;
  await adminDb.collection(COL).doc(targetUid).set(patch, { merge: true });
  invalidateRole(targetUid);
}

export const ROLE_LABEL: Record<UserRole, string> = {
  "super-admin": "Super Admin",
  "security-analyst": "Security Analyst",
  "it-admin": "IT Administrator",
  viewer: "Viewer",
};
