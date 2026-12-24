import type { NextConfig } from "next";
import { API_TRAP_REWRITES, DECOY_PATHS, FAKE_LOGIN_REWRITES } from "./src/lib/honeypotPaths";

const isProd = process.env.NODE_ENV === "production";

// Static security headers for every response. The Content-Security-Policy is
// added per request in src/middleware.ts because it carries a nonce.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Never advertise the framework; decoys set their own X-Powered-By.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  async rewrites() {
    return [
      // Paths that look like an admin login in a browser → render the fake
      // admin/WordPress login page so the attacker sees a convincing form.
      ...FAKE_LOGIN_REWRITES.map((r) => ({ ...r })),
      // xmlrpc.php and the upload paths answer from API style traps.
      ...API_TRAP_REWRITES.map((r) => ({ ...r })),
      // Paths that look like config files, API probes, or scanner targets →
      // route to the decoy responder which returns realistic-looking content.
      ...DECOY_PATHS.map((source) => ({
        source,
        destination: `/api/honeypot/decoy${source}`,
      })),
    ];
  },
};

export default nextConfig;
