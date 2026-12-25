import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { FloodWindow } from "@/lib/floodWindow";
import { isHoneypotPath } from "@/lib/honeypotPaths";
import { envTrust, ipFromHeaders, isLoopback } from "@/lib/ip";

const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? "__sentinel_session";
const AUTH_DOMAIN = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const IS_DEV = process.env.NODE_ENV !== "production";

/**
 * Never counted toward a flood: static assets, the Live console's polling
 * routes (an operator watching the console must not flag themselves) and the
 * flood report itself.
 */
const FLOOD_EXEMPT = [
  "/_next/static",
  "/_next/image",
  "/favicon.ico",
  "/robots.txt",
  "/api/internal/flood",
  "/api/live/feed",
  "/api/live/stats",
];

export function isFloodExempt(pathname: string): boolean {
  return FLOOD_EXEMPT.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** FLOOD_PER_IP_PER_MIN, a positive integer; 120 when unset or invalid. */
function floodThreshold(): number {
  const n = Number(process.env.FLOOD_PER_IP_PER_MIN);
  return Number.isInteger(n) && n > 0 ? n : 120;
}

/**
 * Per instance and in memory only: Firestore is touched only when a report
 * comes back, through the internal flood route.
 */
const floodWindow = new FloodWindow({
  windowMs: 60_000,
  threshold: floodThreshold(),
  maxIps: 2000,
  reportCooldownMs: 5 * 60_000,
});

function makeNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * Nonce based Content-Security-Policy for the app pages. Next.js reads the
 * nonce from the request's CSP header and stamps it on every script it
 * emits, so inline bootstrap scripts keep working without 'unsafe-inline'.
 * 'unsafe-eval' is only added in development for React Fast Refresh.
 */
export function buildCsp(nonce: string): string {
  const firebase = [
    "https://*.googleapis.com",
    "https://*.firebaseapp.com",
    "https://*.firebaseio.com",
    "wss://*.firebaseio.com",
    "https://*.google.com",
    "https://apis.google.com",
  ];
  const frames = [
    "https://*.firebaseapp.com",
    "https://accounts.google.com",
    ...(AUTH_DOMAIN ? [`https://${AUTH_DOMAIN}`] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://apis.google.com${IS_DEV ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${firebase.join(" ")} https://ipwho.is https://tiles.openfreemap.org`,
    "worker-src 'self' blob:",
    `frame-src ${frames.join(" ")}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(IS_DEV ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function middleware(req: NextRequest, event: NextFetchEvent): NextResponse {
  const { pathname } = req.nextUrl;

  // Flood counting comes before every other branch, so decoys count too. A
  // request without a usable client address (no forwarded header, or only a
  // loopback one) is never counted. The report is sent after the response.
  // The counted path is capped at the flood route's 200 character limit, so
  // a flood on a long path still reports.
  const ip = ipFromHeaders(req.headers, envTrust());
  if (ip && !isLoopback(ip) && !isFloodExempt(pathname)) {
    const report = floodWindow.hit(ip, pathname.slice(0, 200), Date.now());
    const secret = process.env.INTERNAL_SECRET || process.env.CRON_SECRET;
    if (report && secret) {
      event.waitUntil(
        fetch(new URL("/api/internal/flood", req.url), {
          method: "POST",
          headers: { "content-type": "application/json", "x-internal-secret": secret },
          body: JSON.stringify(report),
        }).catch(() => undefined),
      );
    }
  }

  // Dashboard pages need a session cookie; the server components re-verify it.
  if (pathname.startsWith("/dashboard")) {
    const session = req.cookies.get(SESSION_COOKIE)?.value;
    if (!session) {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  // Decoys must look like the thing they imitate, and API responses carry no
  // markup, so neither gets the app CSP.
  if (isHoneypotPath(pathname) || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const nonce = makeNonce();
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|txt|xml|woff2?)$).*)",
  ],
};
