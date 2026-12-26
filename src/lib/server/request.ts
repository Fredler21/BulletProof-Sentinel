import { NextRequest } from "next/server";
import { envTrust, ipFromHeaders as parseHeaders, normalizeIp as normalize } from "@/lib/ip";

/**
 * Best-effort client IP. The rules live in `@/lib/ip` (edge safe); this file
 * only feeds them the environment. Set TRUST_FORWARDED_FOR=false when the app
 * is exposed without any reverse proxy.
 */
/** Node reports IPv4 peers as `::ffff:a.b.c.d`; keep the plain IPv4 form. */
export function normalizeIp(ip: string): string {
  return normalize(ip);
}

export function ipFromHeaders(h: Headers): string | null {
  return parseHeaders(h, envTrust());
}

export function getRequestIp(req: NextRequest): string | null {
  return ipFromHeaders(req.headers);
}

export function getRequestUserAgent(req: NextRequest): string | null {
  return req.headers.get("user-agent");
}
