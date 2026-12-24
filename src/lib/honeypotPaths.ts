/**
 * Every public path that is a decoy. Shared by next.config.ts (rewrites) and
 * middleware.ts (which must not add the app's security headers to a page
 * pretending to be WordPress).
 */
export const FAKE_LOGIN_REWRITES: ReadonlyArray<{ source: string; destination: string }> = [
  { source: "/admin", destination: "/honeypot/admin" },
  { source: "/admin/login", destination: "/honeypot/admin" },
  { source: "/admin.php", destination: "/honeypot/admin" },
  { source: "/administrator", destination: "/honeypot/admin" },
  { source: "/login.php", destination: "/honeypot/admin" },
  { source: "/manager/html", destination: "/honeypot/admin" },
  { source: "/wp-admin", destination: "/honeypot/wp-login" },
  { source: "/wp-admin/setup-config.php", destination: "/honeypot/wp-login" },
  { source: "/wp-login.php", destination: "/honeypot/wp-login" },
];

export const DECOY_PATHS: ReadonlyArray<string> = [
  "/.env",
  "/.env.local",
  "/.env.production",
  "/.env.backup",
  "/.git/config",
  "/.git/HEAD",
  "/wp-config.php",
  "/wp-config.php.bak",
  "/phpmyadmin",
  "/phpmyadmin/index.php",
  "/pma",
  "/server-status",
  "/actuator",
  "/actuator/env",
  "/actuator/health",
  "/graphql",
  "/api/graphql",
  "/.aws/credentials",
  "/credentials.json",
  "/config.json",
  "/config.yaml",
  "/backup.sql",
  "/backup.zip",
  "/db.sql",
  "/api/v1/login",
  "/api/v1/auth",
  "/api/v1/users",
  "/api/admin",
  "/cgi-bin/luci",
];

const FAKE_LOGIN_SET = new Set(FAKE_LOGIN_REWRITES.map((r) => r.source));
const DECOY_SET = new Set(DECOY_PATHS);

export function isHoneypotPath(pathname: string): boolean {
  if (FAKE_LOGIN_SET.has(pathname) || DECOY_SET.has(pathname)) return true;
  return (
    pathname.startsWith("/honeypot/") ||
    pathname.startsWith("/api/honeypot/") ||
    pathname.startsWith("/api/v1/trap/") ||
    pathname.startsWith("/t/")
  );
}
