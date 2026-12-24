/**
 * A deliberately misconfigured "PHP/WordPress" site for the e2e run.
 *
 * It is what a customer's neglected marketing site looks like from the
 * outside: version-revealing headers, no security headers, a cookie without
 * any flags, wildcard CORS with credentials, and the classic leaks (/.env,
 * /.git/HEAD, /phpinfo.php, /server-status, /wp-admin/). It also serves the
 * ownership token at /.well-known/sentinel-verify.txt and forwards login
 * attempts on /wp-login.php to Sentinel's Embed API, exactly like a site that
 * installed the beacon would.
 *
 * Every value in here is fake and assembled at runtime so nothing in the repo
 * ever looks like a real credential.
 */
import http from "node:http";
import { once } from "node:events";

const FAKE_DB_PASSWORD = ["wp", "pass", "2019"].join("_");
const FAKE_SALT = ["put", "your", "unique", "phrase", "here"].join(" ");

function readBody(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
  });
}

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress ?? null;
}

function badHeaders(contentType) {
  return {
    "Content-Type": contentType,
    Server: "Apache/2.4.29 (Ubuntu)",
    "X-Powered-By": "PHP/7.2.24",
    "Set-Cookie": "PHPSESSID=0b5e6ad4f9c2b1e7a3d8f6c4b2a1e0d9; path=/",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Credentials": "true",
    "Cache-Control": "no-store",
  };
}

const PAGES = {
  "/": [
    "text/html; charset=utf-8",
    "<!doctype html><html><head><title>Acme Plumbing</title></head><body><h1>Acme Plumbing</h1><p>Same-day service. <a href=\"/wp-login.php\">Staff login</a></p></body></html>",
  ],
  "/.env": [
    "text/plain; charset=utf-8",
    [
      "APP_ENV=production",
      "APP_DEBUG=true",
      "DB_HOST=127.0.0.1",
      "DB_DATABASE=acme_wp",
      "DB_USERNAME=acme",
      `DB_PASSWORD=${FAKE_DB_PASSWORD}`,
      `AUTH_SALT=${FAKE_SALT}`,
      "",
    ].join("\n"),
  ],
  "/.git/HEAD": ["text/plain; charset=utf-8", "ref: refs/heads/master\n"],
  "/phpinfo.php": [
    "text/html; charset=utf-8",
    "<!doctype html><html><body><h1>PHP Version 7.2.24-0ubuntu0.18.04.17</h1><table><tr><td>System</td><td>Linux web01 4.15.0</td></tr></table></body></html>",
  ],
  "/server-status": [
    "text/html; charset=utf-8",
    "<!doctype html><html><body><h1>Apache Server Status for 127.0.0.1</h1><dl><dt>Server Version: Apache/2.4.29 (Ubuntu)</dt><dt>Server uptime: 412 days</dt></dl></body></html>",
  ],
  "/wp-admin/": [
    "text/html; charset=utf-8",
    "<!doctype html><html><body><h1>Dashboard &lsaquo; Acme Plumbing &#8212; WordPress</h1><p>Howdy, admin</p></body></html>",
  ],
};

function loginForm(errored) {
  return `<!doctype html><html><head><title>Log In &lsaquo; Acme Plumbing &#8212; WordPress</title></head><body>
${errored ? '<div id="login_error"><strong>Error:</strong> The password you entered for the username is incorrect.</div>' : ""}
<form method="post" action="/wp-login.php"><label>Username<input name="log"></label><label>Password<input type="password" name="pwd"></label><button>Log In</button></form>
</body></html>`;
}

/**
 * Starts the mock site. `config.verifyToken` and `config.beacon` can be set
 * after start, so the harness can create the Sentinel asset and project
 * first and hand their values to the site.
 */
export async function startVulnerableSite({ port = 0, verifyToken = null, beacon = null } = {}) {
  const config = { verifyToken, beacon };
  const attempts = [];
  const beaconResults = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;

    if (path === "/.well-known/sentinel-verify.txt") {
      if (!config.verifyToken) {
        res.writeHead(404, badHeaders("text/plain; charset=utf-8"));
        return res.end("Not Found");
      }
      res.writeHead(200, badHeaders("text/plain; charset=utf-8"));
      return res.end(config.verifyToken + "\n");
    }

    if (path === "/wp-login.php") {
      if (req.method !== "POST") {
        res.writeHead(200, badHeaders("text/html; charset=utf-8"));
        return res.end(loginForm(url.searchParams.has("err")));
      }
      const form = new URLSearchParams(await readBody(req));
      const username = form.get("log") ?? "";
      const password = form.get("pwd") ?? "";
      const ip = clientIp(req);
      const userAgent = req.headers["user-agent"] ?? null;
      attempts.push({ username, passwordLength: password.length, ip, userAgent });

      // What a customer site does with the beacon installed: tell Sentinel
      // about the attempt, never store or forward the password itself.
      if (config.beacon) {
        try {
          const r = await fetch(`${config.beacon.url}/api/v1/beacon`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-sentinel-key": config.beacon.apiKey,
            },
            body: JSON.stringify({
              path: "/wp-login.php",
              method: "POST",
              ip,
              userAgent,
              username,
              passwordLength: password.length,
            }),
          });
          beaconResults.push({ status: r.status, body: await r.json().catch(() => ({})) });
        } catch (err) {
          beaconResults.push({ status: null, error: err instanceof Error ? err.message : String(err) });
        }
      }
      res.writeHead(200, badHeaders("text/html; charset=utf-8"));
      return res.end(loginForm(true));
    }

    const page = PAGES[path];
    if (page) {
      res.writeHead(200, badHeaders(page[0]));
      return res.end(page[1]);
    }
    res.writeHead(404, badHeaders("text/html; charset=utf-8"));
    res.end("<!doctype html><html><body><h1>Not Found</h1><hr><address>Apache/2.4.29 (Ubuntu) Server at 127.0.0.1</address></body></html>");
  });

  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address().port;
  return {
    port: bound,
    origin: `http://127.0.0.1:${bound}`,
    config,
    attempts,
    beaconResults,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// Manual use: `node tests/e2e/vulnerable-site.mjs 3150`
if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, "/")}`).href) {
  const site = await startVulnerableSite({ port: Number(process.argv[2] ?? 3150) });
  console.log(`vulnerable mock site listening on ${site.origin}`);
}
