import { isIP } from "node:net";
import { lookup } from "node:dns/promises";
import { isFakeFirebase } from "@/lib/firebase/admin";

/**
 * Guards for anything that makes outbound requests on behalf of a user
 * (the vulnerability scanner). Blocks loopback, private, link-local, cloud
 * metadata and other non-public destinations so the scanner cannot be turned
 * into an SSRF proxy against our own network.
 */

function ipv4ToInt(ip: string): number {
  const p = ip.split(".").map((n) => Number(n));
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

const V4_BLOCKED: Array<[string, number]> = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local + cloud metadata (169.254.169.254)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];

function v4InCidr(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return ((ipv4ToInt(ip) & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0);
}

function expandV6(ip: string): string[] | null {
  // Returns 8 hextets as lowercase hex strings, or null if unparsable.
  let addr = ip.toLowerCase();
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);
  // Embedded IPv4 tail (::ffff:1.2.3.4)
  const v4 = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    addr =
      addr.slice(0, -v4[1].length) +
      ((n >>> 16) & 0xffff).toString(16) +
      ":" +
      (n & 0xffff).toString(16);
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const full = [...head, ...Array(missing).fill("0"), ...tail];
  return full.map((h) => h.padStart(4, "0"));
}

/** True for loopback, private, link-local, multicast, metadata and reserved ranges. */
export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    return V4_BLOCKED.some(([base, bits]) => v4InCidr(ip, base, bits));
  }
  if (kind === 6) {
    const h = expandV6(ip);
    if (!h) return true;
    const joined = h.join("");
    if (/^0{31}[01]$/.test(joined)) return true; // :: and ::1
    // IPv4-mapped (::ffff:a.b.c.d) → check the embedded v4
    if (h.slice(0, 5).every((x) => x === "0000") && h[5] === "ffff") {
      const hi = parseInt(h[6], 16);
      const lo = parseInt(h[7], 16);
      const v4 = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
      return isPrivateIp(v4);
    }
    const first = parseInt(h[0], 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (h[0] === "2001" && h[1] === "0db8") return true; // documentation
    if (h[0] === "0064" && h[1] === "ff9b") {
      // 64:ff9b::/96 NAT64 — check embedded v4
      const hi = parseInt(h[6], 16);
      const lo = parseInt(h[7], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`);
    }
    return false;
  }
  return true; // not an IP at all: treat as unsafe
}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
  ".intranet",
];

export function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (h === "localhost" || h === "metadata" || h === "metadata.google.internal")
    return true;
  if (!h.includes(".")) return true; // bare hostnames resolve to LAN names
  return BLOCKED_HOST_SUFFIXES.some((s) => h.endsWith(s));
}

/**
 * Test hook. The e2e run scans a deliberately vulnerable mock site that
 * listens on 127.0.0.1, which the guard below would (rightly) refuse. With
 * the in-memory Firebase fake active AND SENTINEL_SCAN_ALLOW_LOOPBACK=1 the
 * literal host 127.0.0.1 is allowed. Nothing else is: not localhost, not
 * ::1, not 127.0.0.2. The fake is refused on Vercel, so this can never apply
 * in production.
 */
function loopbackScanAllowed(host: string): boolean {
  return (
    host === "127.0.0.1" &&
    isFakeFirebase() &&
    process.env.SENTINEL_SCAN_ALLOW_LOOPBACK === "1"
  );
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

/**
 * Parse and validate a user supplied URL. Throws UnsafeUrlError when the URL
 * is not plain http(s), embeds credentials, or points at a non-public host.
 * Resolves DNS so a public hostname that maps to a private address (DNS
 * rebinding style) is also rejected.
 */
export interface PublicUrlOptions {
  /**
   * True only for scan targets (assets and full scans). Lets the e2e loopback
   * hook apply there and nowhere else: webhooks, quick checks and every other
   * caller keep refusing loopback even while the hook is on.
   */
  scanTarget?: boolean;
}

export async function assertPublicHttpUrl(
  raw: string,
  options: PublicUrlOptions = {},
): Promise<URL> {
  let url: URL;
  try {
    const trimmed = raw.trim();
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new UnsafeUrlError("Enter a valid URL such as https://example.com");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UnsafeUrlError("URL must use http or https");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (options.scanTarget && loopbackScanAllowed(host)) return url;
    if (isPrivateIp(host)) {
      throw new UnsafeUrlError(
        "Private, loopback and internal addresses cannot be scanned",
      );
    }
    return url;
  }
  if (isBlockedHostname(host)) {
    throw new UnsafeUrlError("Internal hostnames cannot be scanned");
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError(`Could not resolve ${host}`);
  }
  if (addresses.length === 0) {
    throw new UnsafeUrlError(`Could not resolve ${host}`);
  }
  if (addresses.some((a) => isPrivateIp(a.address))) {
    throw new UnsafeUrlError(
      `${host} resolves to a private address and cannot be scanned`,
    );
  }
  return url;
}
