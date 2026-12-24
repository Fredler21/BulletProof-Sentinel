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
  { source: "/phpmyadmin", destination: "/honeypot/phpmyadmin" },
  { source: "/phpmyadmin/index.php", destination: "/honeypot/phpmyadmin" },
  { source: "/phpMyAdmin", destination: "/honeypot/phpmyadmin" },
  { source: "/phpMyAdmin/index.php", destination: "/honeypot/phpmyadmin" },
  { source: "/pma", destination: "/honeypot/phpmyadmin" },
  { source: "/pma/index.php", destination: "/honeypot/phpmyadmin" },
  { source: "/mysql", destination: "/honeypot/phpmyadmin" },
  { source: "/dbadmin", destination: "/honeypot/phpmyadmin" },
];

/**
 * Public paths answered by an API style trap (no page). xmlrpc.php records
 * XML-RPC credential attempts; the upload paths record webshell drops.
 */
export const API_TRAP_REWRITES: ReadonlyArray<{ source: string; destination: string }> = [
  { source: "/xmlrpc.php", destination: "/api/honeypot/xmlrpc" },
  { source: "/wordpress/xmlrpc.php", destination: "/api/honeypot/xmlrpc" },
  { source: "/wp/xmlrpc.php", destination: "/api/honeypot/xmlrpc" },
  { source: "/upload.php", destination: "/api/honeypot/upload" },
  { source: "/upload", destination: "/api/honeypot/upload" },
  { source: "/api/upload", destination: "/api/honeypot/upload" },
  { source: "/files/upload", destination: "/api/honeypot/upload" },
  { source: "/fileupload.php", destination: "/api/honeypot/upload" },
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
const API_TRAP_SET = new Set(API_TRAP_REWRITES.map((r) => r.source));
const DECOY_SET = new Set(DECOY_PATHS);

export function isHoneypotPath(pathname: string): boolean {
  if (FAKE_LOGIN_SET.has(pathname) || API_TRAP_SET.has(pathname) || DECOY_SET.has(pathname)) return true;
  return (
    pathname.startsWith("/honeypot/") ||
    pathname.startsWith("/api/honeypot/") ||
    pathname.startsWith("/api/v1/trap/") ||
    pathname.startsWith("/t/")
  );
}

/**
 * Where a decoy login form sends the visitor after a failed attempt: the
 * public path the form was posted from, read from the referer and accepted
 * only when it is a known fake-login path, or a realistic default.
 */
export function decoyReturnPath(h: Headers, fallback: string): string {
  const ref = h.get("referer");
  if (ref) {
    try {
      const p = new URL(ref).pathname;
      if (FAKE_LOGIN_SET.has(p)) return p;
    } catch {
      /* not a url */
    }
  }
  return fallback;
}
