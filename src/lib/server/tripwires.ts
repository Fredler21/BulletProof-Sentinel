import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { cached, invalidate } from "@/lib/server/cache";
import { recordSecurityEvent } from "@/lib/server/events";
import { getOrdered } from "@/lib/server/firestoreQuery";
import {
  checkRateLimit,
  isQuotaError,
  markQuotaExceeded,
  shouldRecordHoneypotHit,
} from "@/lib/server/quotaGuard";
import type { Tripwire, TripwireKind } from "@/lib/types";

/**
 * Tripwires are canary tokens: a unique URL or a fake API key that nobody
 * legitimate ever uses. Leave one in a backup, a config file or a password
 * manager; the moment it is used, Sentinel records a high severity event
 * with the source address, so the alert itself tells you what was taken.
 */

const COL = "tripwires";
const MAX_PER_USER = 200;

export const TRIPWIRE_KINDS: ReadonlyArray<TripwireKind> = ["url", "api-key"];

/** URL tokens are base64url; API key tokens add the embed key prefix. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,96}$/;

export const TRIPWIRE_KIND_LABEL: Record<TripwireKind, string> = {
  url: "Web link",
  "api-key": "API key",
};

export function isTripwireKind(value: unknown): value is TripwireKind {
  return typeof value === "string" && (TRIPWIRE_KINDS as string[]).includes(value);
}

export function hashTripwireToken(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function tripwireTokenPrefix(value: string): string {
  return value.slice(0, 6);
}

/**
 * A fresh secret. API key tokens are shaped like a real Sentinel embed key
 * (assembled at runtime so no literal key ever sits in the source), which is
 * exactly what an attacker who finds one in a leaked repo will try first.
 */
export function generateTripwireToken(kind: TripwireKind): string {
  const raw = crypto.randomBytes(18).toString("base64url");
  if (kind === "api-key") return ["bps", "live", raw].join("_");
  return raw;
}

export function tripwireUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, "")}/t/${token}`;
}

export interface TripwireInput {
  kind: TripwireKind;
  label: string;
  memo: string;
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** Shape check for the create endpoint. Pure, so it is unit tested. */
export function parseTripwireInput(body: unknown): ParseResult<TripwireInput> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (!isTripwireKind(b.kind)) {
    return { ok: false, error: "Choose a tripwire type: web link or API key." };
  }
  const label = typeof b.label === "string" ? b.label.trim() : "";
  if (!label) return { ok: false, error: "Give the tripwire a label so the alert makes sense." };
  if (label.length > 80) return { ok: false, error: "Keep the label under 80 characters." };
  const memo = typeof b.memo === "string" ? b.memo.trim().slice(0, 300) : "";
  return { ok: true, value: { kind: b.kind, label, memo } };
}

function cacheKey(ownerUid: string): string {
  return `tripwires:user:${ownerUid}`;
}

export async function createTripwire(input: {
  ownerUid: string;
  kind: TripwireKind;
  label: string;
  memo?: string;
}): Promise<{ tripwire: Tripwire; token: string }> {
  const existing = await listTripwiresForUser(input.ownerUid);
  if (existing.length >= MAX_PER_USER) {
    throw new Error("TRIPWIRE_LIMIT");
  }
  const token = generateTripwireToken(input.kind);
  const ref = adminDb.collection(COL).doc();
  const tripwire: Tripwire = {
    id: ref.id,
    ownerUid: input.ownerUid,
    kind: input.kind,
    label: input.label.slice(0, 80),
    memo: (input.memo ?? "").slice(0, 300),
    tokenHash: hashTripwireToken(token),
    tokenPrefix: tripwireTokenPrefix(token),
    createdAt: Date.now(),
    hits: 0,
    lastHitAt: null,
  };
  await ref.set(tripwire);
  invalidate(cacheKey(input.ownerUid));
  return { tripwire, token };
}

export async function listTripwiresForUser(ownerUid: string): Promise<Tripwire[]> {
  return cached(cacheKey(ownerUid), 30_000, () =>
    // Composite index: tripwires (ownerUid ASC, createdAt DESC).
    getOrdered<Tripwire>(
      adminDb.collection(COL).where("ownerUid", "==", ownerUid),
      "createdAt",
      "desc",
      MAX_PER_USER,
    ),
  );
}

export async function findTripwireByToken(value: string): Promise<Tripwire | null> {
  if (!TOKEN_PATTERN.test(value)) return null;
  const snap = await adminDb
    .collection(COL)
    .where("tokenHash", "==", hashTripwireToken(value))
    .limit(1)
    .get();
  if (snap.empty) return null;
  return snap.docs[0].data() as Tripwire;
}

export async function deleteTripwire(id: string, ownerUid: string): Promise<boolean> {
  const ref = adminDb.collection(COL).doc(id);
  const snap = await ref.get();
  const data = snap.data() as Tripwire | undefined;
  if (!data || data.ownerUid !== ownerUid) return false;
  await ref.delete();
  invalidate(cacheKey(ownerUid));
  return true;
}

export interface TripwireHit {
  ip: string | null;
  userAgent: string | null;
  referer: string | null;
  method: string;
  via: "url" | "beacon";
}

export type TripwireOutcome = "recorded" | "throttled" | "failed";

/**
 * Records a use of the token. Never throws: the public trigger must answer
 * the same way whether or not Firestore is healthy.
 */
export async function triggerTripwire(
  tripwire: Tripwire,
  hit: TripwireHit,
): Promise<TripwireOutcome> {
  try {
    const now = Date.now();
    void adminDb
      .collection(COL)
      .doc(tripwire.id)
      .update({ hits: FieldValue.increment(1), lastHitAt: now })
      .catch((err: unknown) => {
        if (isQuotaError(err)) markQuotaExceeded();
      });
    invalidate(cacheKey(tripwire.ownerUid));

    const guard = shouldRecordHoneypotHit({
      projectId: `tripwire:${tripwire.id}`,
      ip: hit.ip,
      path: hit.via,
    });
    if (!guard.allow) return "throttled";

    await recordSecurityEvent({
      type: "tripwire.triggered",
      severity: "high",
      message:
        tripwire.kind === "url"
          ? `Tripwire link opened: ${tripwire.label}`
          : `Tripwire API key used: ${tripwire.label}`,
      ip: hit.ip,
      userAgent: hit.userAgent,
      route: tripwire.kind === "url" ? `/t/${tripwire.tokenPrefix}…` : "/api/v1/beacon",
      ownerUid: tripwire.ownerUid,
      metadata: {
        tripwireId: tripwire.id,
        tripwireLabel: tripwire.label,
        tripwireKind: tripwire.kind,
        memo: tripwire.memo || null,
        via: hit.via,
        method: hit.method,
        referer: hit.referer ? hit.referer.slice(0, 200) : null,
      },
    });
    return "recorded";
  } catch (err) {
    if (isQuotaError(err)) markQuotaExceeded();
    // eslint-disable-next-line no-console
    console.warn(
      "[tripwire] hit not recorded:",
      err instanceof Error ? err.message : err,
    );
    return "failed";
  }
}

/**
 * Called by the beacon when a presented key matches no project. One lookup
 * per bad key, rate limited per source so a key guessing loop cannot turn
 * into a Firestore query flood.
 */
export async function maybeTriggerApiKeyTripwire(
  key: string,
  hit: Omit<TripwireHit, "via">,
): Promise<TripwireOutcome | "no-match"> {
  if (!TOKEN_PATTERN.test(key)) return "no-match";
  const limit = checkRateLimit("tripwire:lookup", hit.ip ?? "unknown", 30, 60_000);
  if (!limit.allow) return "throttled";
  const tripwire = await findTripwireByToken(key).catch(() => null);
  if (!tripwire || tripwire.kind !== "api-key") return "no-match";
  return triggerTripwire(tripwire, { ...hit, via: "beacon" });
}
