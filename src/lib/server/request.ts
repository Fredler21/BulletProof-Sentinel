import { NextRequest } from "next/server";
import { isIP } from "node:net";

/**
 * Best-effort client IP.
 *
 * On Vercel the platform sets `x-real-ip` and `x-vercel-forwarded-for` from
 * the TCP connection, so those are trustworthy. Elsewhere we fall back to the
 * *last* entry of X-Forwarded-For, which is the one appended by the nearest
 * proxy; the first entry is whatever the client chose to send. If the app is
 * exposed without any reverse proxy the header is entirely client controlled;
 * set TRUST_FORWARDED_FOR=false in that case to ignore it.
 */
/** Node reports IPv4 peers as `::ffff:a.b.c.d`; keep the plain IPv4 form. */
export function normalizeIp(ip: string): string {
  const v = ip.trim();
  const mapped = /^::ffff:([0-9]{1,3}(?:[.][0-9]{1,3}){3})$/i.exec(v);
  return mapped && isIP(mapped[1]) === 4 ? mapped[1] : v;
}

export function ipFromHeaders(h: Headers): string | null {
  const vercel = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip");
  if (process.env.VERCEL && vercel && isIP(vercel.trim())) return normalizeIp(vercel);

  if ((process.env.TRUST_FORWARDED_FOR ?? "true").toLowerCase() !== "false") {
    const fwd = h.get("x-forwarded-for");
    if (fwd) {
      const parts = fwd
        .split(",")
        .map((s) => s.trim())
        .filter((s) => isIP(s));
      const pick = parts[parts.length - 1];
      if (pick) return normalizeIp(pick);
    }
  }
  const real = h.get("x-real-ip")?.trim();
  if (real && isIP(real)) return normalizeIp(real);
  return null;
}

export function getRequestIp(req: NextRequest): string | null {
  return ipFromHeaders(req.headers);
}

export function getRequestUserAgent(req: NextRequest): string | null {
  return req.headers.get("user-agent");
}
