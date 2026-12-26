/**
 * Edge safe IP helpers. This module must import nothing: the edge middleware
 * uses it and node:net is not available there.
 */

const OCTET = "(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])";
const V4 = new RegExp("^" + OCTET + "(?:[.]" + OCTET + "){3}$");
const HEX_GROUP = /^[0-9a-fA-F]{1,4}$/;

function v6GroupCount(part: string): number {
  if (part === "") return 0;
  const groups = part.split(":");
  let count = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (i === groups.length - 1 && g.includes(".")) {
      if (!V4.test(g)) return -1;
      count += 2;
    } else if (HEX_GROUP.test(g)) {
      count += 1;
    } else {
      return -1;
    }
  }
  return count;
}

function isV6(s: string): boolean {
  if (!s.includes(":")) return false;
  const halves = s.split("::");
  if (halves.length > 2) return false;
  if (halves.length === 1) return v6GroupCount(halves[0]) === 8;
  const [head, tail] = halves;
  // A dotted quad is only valid as the very last group of the address.
  if (head.includes(".")) return false;
  const a = v6GroupCount(head);
  const b = v6GroupCount(tail);
  return a >= 0 && b >= 0 && a + b <= 7;
}

/** 4 for a dotted quad, 6 for an IPv6 literal, 0 for anything else. */
export function isIp(s: string): 0 | 4 | 6 {
  if (V4.test(s)) return 4;
  return isV6(s) ? 6 : 0;
}

/** Node reports IPv4 peers as `::ffff:a.b.c.d`; keep the plain IPv4 form. */
export function normalizeIp(ip: string): string {
  const v = ip.trim();
  const mapped = /^::ffff:([0-9]{1,3}(?:[.][0-9]{1,3}){3})$/i.exec(v);
  return mapped && isIp(mapped[1]) === 4 ? mapped[1] : v;
}

export function isLoopback(ip: string): boolean {
  const v = ip.toLowerCase();
  return (
    v.startsWith("127.") ||
    v === "::1" ||
    v.startsWith("::ffff:127.") ||
    v === "::"
  );
}

export function sanitizeIpId(ip: string): string {
  return ip.replace(/[^a-zA-Z0-9]/g, "_");
}

export interface IpTrust {
  vercel: boolean;
  trustForwarded: boolean;
}

export function envTrust(): IpTrust {
  return {
    vercel: Boolean(process.env.VERCEL),
    trustForwarded: (process.env.TRUST_FORWARDED_FOR ?? "true").toLowerCase() !== "false",
  };
}

/**
 * Best-effort client IP. On Vercel the platform sets `x-real-ip` and
 * `x-vercel-forwarded-for` from the TCP connection, so those are trustworthy.
 * Elsewhere we use the last valid entry of X-Forwarded-For (appended by the
 * nearest proxy), then X-Real-IP. Off Vercel both headers are only as honest
 * as the reverse proxy in front, which must overwrite them; when forwarding
 * is not trusted neither is read and the address is null, so no per address
 * rule (flood, brute force, auto block, rate limits) runs.
 */
export function ipFromHeaders(h: Headers, env: IpTrust): string | null {
  const vercel = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip");
  if (env.vercel && vercel && isIp(vercel.trim())) return normalizeIp(vercel);
  if (!env.vercel && !env.trustForwarded) return null;

  if (env.trustForwarded) {
    const fwd = h.get("x-forwarded-for");
    if (fwd) {
      const parts = fwd
        .split(",")
        .map((s) => s.trim())
        .filter((s) => isIp(s));
      const pick = parts[parts.length - 1];
      if (pick) return normalizeIp(pick);
    }
  }
  const real = h.get("x-real-ip")?.trim();
  if (real && isIp(real)) return normalizeIp(real);
  return null;
}
