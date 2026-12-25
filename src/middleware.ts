import { NextRequest, NextResponse } from "next/server";
import { isHoneypotPath } from "@/lib/honeypotPaths";

const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? "__sentinel_session";
const AUTH_DOMAIN = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const IS_DEV = process.env.NODE_ENV !== "production";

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

export function middleware(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;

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
