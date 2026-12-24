import { NextResponse, type NextRequest } from "next/server";
import { isIP } from "node:net";
import { recordSecurityEvent } from "@/lib/server/events";
import { bumpProjectHits, findProjectByApiKey } from "@/lib/server/projects";
import { isIpBlocked } from "@/lib/server/blocklist";
import { checkRateLimit, shouldRecordHoneypotHit } from "@/lib/server/quotaGuard";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { maybeTriggerApiKeyTripwire } from "@/lib/server/tripwires";
import type { BeaconPayload, ThreatSeverity } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Events per project per minute, across all source IPs. Stops one leaked
// embed key from flooding the dashboard or burning Firestore writes.
const PROJECT_EVENTS_PER_MIN = 120;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Sentinel-Key, Authorization",
  "Access-Control-Max-Age": "86400",
};

function withCors(res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  return res;
}

function readApiKey(req: NextRequest): string | null {
  const header = req.headers.get("x-sentinel-key");
  if (header) return header.trim();
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return null;
}

function pickSeverity(payload: BeaconPayload): ThreatSeverity {
  // Credential captures are high; everything else defaults to medium so it
  // still surfaces in the live console without spamming alerts.
  if (payload.username || (payload.passwordLength ?? 0) > 0) return "high";
  return "medium";
}

export async function OPTIONS(): Promise<Response> {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function POST(req: NextRequest): Promise<Response> {
  const apiKey = readApiKey(req);
  if (!apiKey || apiKey.length > 128) {
    return withCors(
      NextResponse.json(
        { ok: false, error: "missing_api_key" },
        { status: 401 },
      ),
    );
  }

  const project = apiKey.startsWith("bps_")
    ? await findProjectByApiKey(apiKey)
    : null;
  if (!project) {
    // A key that matches no project may be a tripwire someone planted on
    // purpose; a use of it is the signal. The caller still gets a plain 401.
    await maybeTriggerApiKeyTripwire(apiKey, {
      ip: getRequestIp(req),
      userAgent: getRequestUserAgent(req),
      referer: req.headers.get("referer"),
      method: "POST",
    });
    return withCors(
      NextResponse.json(
        { ok: false, error: apiKey.startsWith("bps_") ? "invalid_api_key" : "missing_api_key" },
        { status: 401 },
      ),
    );
  }

  const projectLimit = checkRateLimit(
    "beacon:project",
    project.id,
    PROJECT_EVENTS_PER_MIN,
    60_000,
  );
  if (!projectLimit.allow) {
    return withCors(
      NextResponse.json(
        { ok: false, error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(projectLimit.retryAfterSec) } },
      ),
    );
  }

  let body: BeaconPayload;
  try {
    body = (await req.json()) as BeaconPayload;
  } catch {
    return withCors(
      NextResponse.json(
        { ok: false, error: "invalid_json" },
        { status: 400 },
      ),
    );
  }

  const path = String(body.path ?? "").slice(0, 300);
  if (!path) {
    return withCors(
      NextResponse.json(
        { ok: false, error: "missing_path" },
        { status: 400 },
      ),
    );
  }

  // A server-side integration may forward the real visitor IP; a browser
  // snippet cannot know it. Accept a reported IP only when it parses, and tag
  // the event so automatic blocking never acts on a value the caller chose.
  const reported =
    typeof body.ip === "string" && isIP(body.ip.trim()) ? body.ip.trim() : null;
  const connectionIp = getRequestIp(req);
  const ip = reported ?? connectionIp;
  if (await isIpBlocked(ip)) {
    return withCors(
      NextResponse.json(
        { ok: false, error: "ip_blocked" },
        { status: 403 },
      ),
    );
  }
  const userAgent =
    (body.userAgent ?? getRequestUserAgent(req))?.toString().slice(0, 400) ??
    null;
  const severity = pickSeverity(body);
  const username = body.username ? String(body.username).slice(0, 200) : "";
  const passwordLength = Math.max(
    0,
    Math.min(1024, Number(body.passwordLength ?? 0) || 0),
  );

  const baseMessage =
    body.message?.toString().slice(0, 300) ??
    (username
      ? `Embedded honeypot credential attempt on ${path}: ${username || "(empty)"} / ${passwordLength ? "***" : "(empty)"}`
      : `Embedded honeypot triggered: ${path}`);

  // Quota guard: dedupe (10-min window) + per-IP rate limit. Always return
  // success to the attacker so the trap behaviour is unchanged.
  const isCred = Boolean(username || passwordLength);
  const guard = shouldRecordHoneypotHit({
    projectId: project.id,
    ip,
    // Treat credential attempts as distinct events so unique creds still log.
    path: isCred ? `${path}#cred:${username || ""}:${passwordLength}` : path,
  });
  if (!guard.allow) {
    return withCors(
      NextResponse.json(
        { ok: true, deduped: true, reason: guard.reason },
        { status: 202 },
      ),
    );
  }

  // Trim metadata to only the important fields to keep doc size small.
  const metadata = {
    projectId: project.id,
    projectName: project.name,
    projectDomain: project.domain,
    embedded: true,
    ipSource: reported ? "reported" : "connection",
    ...(reported && connectionIp ? { reporterIp: connectionIp } : {}),
    method: body.method ? String(body.method).slice(0, 10) : "POST",
    ...(username ? { username } : {}),
    ...(passwordLength ? { passwordLength } : {}),
  };

  let eventId: string | null = null;
  try {
    const event = await recordSecurityEvent({
      type: isCred ? "honeypot.credentials" : "honeypot.trigger",
      severity,
      message: baseMessage,
      ip,
      userAgent,
      route: path,
      ownerUid: project.ownerUid,
      metadata,
    });
    eventId = event.id;
  } catch {
    /* swallow — never break the trap */
  }

  // bumpProjectHits is internally throttled.
  await bumpProjectHits(project.id);

  return withCors(
    NextResponse.json({ ok: true, eventId, severity }, { status: 201 }),
  );
}
