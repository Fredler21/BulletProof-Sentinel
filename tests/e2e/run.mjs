/**
 * End-to-end smoke test against a production build, with Firebase replaced by
 * the in-memory fake (SENTINEL_FAKE_FIREBASE=1). Run `npm run build` first.
 *
 *   npm run test:e2e
 *
 * It starts `next start` on a free port, exercises the public decoys, the
 * session/role flow, input validation, the scanner guard rails, the console
 * tools (tripwires, IP investigator, integrations, quick check) and sign-out
 * revocation, then stops the server and exits non-zero on any failure.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import net from "node:net";
import { runVulnerableTargetChecks } from "./vulnerable-target.mjs";

const require = createRequire(import.meta.url);
const NEXT_BIN = require.resolve("next/dist/bin/next");
const CRON_SECRET = "e2e-cron-secret";
const INTERNAL_SECRET = "e2e-internal-secret";

const DARK_RE = /<html[^>]*class="[^"]*\bdark\b/;

const failures = [];
let passed = 0;

function check(name, ok, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(`${name}${detail ? ` (${detail})` : ""}`);
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ""}`);
  }
}

async function freePort() {
  const srv = net.createServer();
  srv.listen(0, "127.0.0.1");
  await once(srv, "listening");
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));
  return port;
}

async function waitFor(url, ms = 90_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not start within ${ms}ms`);
}

function cookieFrom(res) {
  const raw = res.headers.get("set-cookie") ?? "";
  const m = /__sentinel_session=([^;]*)/.exec(raw);
  return m ? `__sentinel_session=${m[1]}` : null;
}

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      SENTINEL_FAKE_FIREBASE: "1",
      SENTINEL_ALLOWED_EMAILS: "alice@example.com,bob@example.com",
      CRON_SECRET,
      INTERNAL_SECRET,
      // Never let a real Resend key on this machine send test mail from the suite.
      RESEND_API_KEY: "",
      NEXT_TELEMETRY_DISABLED: "1",
      // Lets the scanner reach the vulnerable mock site on 127.0.0.1 (fake
      // mode only, see urlSafety.ts) and turns on automatic blocking so the
      // auto-block checks can run.
      SENTINEL_SCAN_ALLOW_LOOPBACK: "1",
      AUTO_BLOCK_ENABLED: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  child.stdout.on("data", (d) => (serverLog += d));
  child.stderr.on("data", (d) => (serverLog += d));

  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", resolve);
      if (process.platform === "win32") {
        spawn("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
      setTimeout(resolve, 5000);
    });

  try {
    await waitFor(`${base}/`);
    const get = (path, init = {}) => fetch(base + path, { redirect: "manual", ...init });
    const json = async (res) => res.json().catch(() => ({}));
    const post = (path, body, headers = {}) =>
      fetch(base + path, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      });

    console.log("\nSecurity headers and CSP");
    {
      const home = await get("/");
      check("landing page renders", home.status === 200, String(home.status));
      check("X-Content-Type-Options", home.headers.get("x-content-type-options") === "nosniff");
      check("X-Frame-Options DENY", home.headers.get("x-frame-options") === "DENY");
      check("Referrer-Policy set", !!home.headers.get("referrer-policy"));
      check("Permissions-Policy set", !!home.headers.get("permissions-policy"));
      check("no X-Powered-By", home.headers.get("x-powered-by") === null);
      const csp = home.headers.get("content-security-policy") ?? "";
      check("CSP carries a nonce", csp.includes("'nonce-") && csp.includes("frame-ancestors 'none'"), csp.slice(0, 60));
      check("CSP allows the map tiles and the map worker", csp.includes("https://tiles.openfreemap.org") && csp.includes("worker-src 'self' blob:"), csp.slice(0, 200));
      const login = await get("/login");
      check("login page renders", login.status === 200, String(login.status));
      const loginHtml = await login.text();
      const cssHref = /href="([^"]+.css)"/.exec(loginHtml)?.[1];
      const css = cssHref ? await (await get(cssHref)).text() : "";
      const faceFor = (name) => new RegExp(`font-family:[ ]*["']?${name}`).test(css);
      check("app pages self host Sora, Inter and JetBrains Mono through next/font", faceFor("Sora") && faceFor("Inter") && faceFor("JetBrains Mono") && css.includes("/_next/static/media/") && !css.includes("fonts.gstatic.com") && !css.includes("fonts.googleapis.com"), cssHref ?? "no stylesheet");
      const homeHtml = await home.text();
      check("night shift is the default: dark class on <html>", DARK_RE.test(homeHtml));
      check("night shift switch is rendered", homeHtml.includes('role="switch"') && homeHtml.includes("Night shift"));
      const night = await get("/login", { headers: { cookie: "sentinel-theme=dark" } });
      check("night shift cookie renders the dark theme on the server", DARK_RE.test(await night.text()));
      const junk = await get("/login", { headers: { cookie: "sentinel-theme=purple" } });
      check("unknown theme cookie falls back to night shift", DARK_RE.test(await junk.text()));
      const day = await get("/login", { headers: { cookie: "sentinel-theme=light" } });
      check("an explicit day shift cookie keeps day shift", !DARK_RE.test(await day.text()));
    }

    console.log("\nHoneypot decoys answer without Firestore");
    {
      const env = await get("/.env");
      const envBody = await env.text();
      check("/.env is a decoy, not an error page", env.status === 200 && envBody.includes("DATABASE_URL="), String(env.status));
      check("/.env carries no app CSP", env.headers.get("content-security-policy") === null);
      check("/.env marks the trap (playful mode)", env.headers.get("x-sentinel-trap") === "1");
      const wp = await get("/wp-login.php");
      const wpText = await wp.text();
      check("/wp-login.php renders the fake WordPress form", wp.status === 200 && wpText.includes("WordPress"), String(wp.status));
      check("/wp-login.php never carries the product name in its title", /<title>Log In[^<]*WordPress<\/title>/.test(wpText) && !/<title>[^<]*Sentinel/i.test(wpText), (wpText.match(/<title>[^<]*<\/title>/) || [""])[0]);
      for (const decoyPath of ["/wp-login.php", "/admin", "/phpmyadmin"]) {
        const decoyHtml = await (await get(decoyPath, { headers: { "x-forwarded-for": "198.51.100.124" } })).text();
        check(`${decoyPath} never names the product anywhere in its markup`, !/sentinel/i.test(decoyHtml) && !/honeypot/i.test(decoyHtml) && !/intrusion detection/i.test(decoyHtml), (decoyHtml.match(/.{0,40}(sentinel|honeypot).{0,40}/i) || [""])[0]);
      }
      const admin = await get("/admin");
      check("/admin renders the fake admin console", admin.status === 200 && (await admin.text()).includes("Admin Console"), String(admin.status));
      const users = await get("/api/honeypot/v1/users");
      check("/api/honeypot/v1/users fakes a DB error", users.status === 500);
      const git = await get("/.git/config");
      check("/.git/config looks like a git config", (await git.text()).includes("[remote"));
      const creds = await fetch(base + "/api/honeypot/wp-login", {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "203.0.113.77" },
        body: "log=admin&pwd=hunter2",
      });
      check("credential attempt redirects back with err=1", creds.status === 303 && (creds.headers.get("location") ?? "").includes("err=1"), String(creds.status));
      for (const [publicPath, body] of [["/wp-login.php", "log=editor&pwd=letmein&wp-submit=Log+In"], ["/admin", "username=root&password=toor"], ["/pma", "pma_username=root&pma_password=root&server=1"]]) {
        const pub = await fetch(base + publicPath, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "198.51.100.123", "user-agent": "e2e-public-post", referer: base + publicPath }, body });
        const loc = pub.headers.get("location") ?? "";
        check(`${publicPath} accepts the decoy form on its public path`, pub.status === 303 && loc.includes(publicPath + "?err=1") && !/honeypot/i.test(loc), `${pub.status} ${loc}`);
      }
    }

    console.log("\nAuthentication and roles");
    const dash = await get("/dashboard");
    check("dashboard without a session redirects to login with next", dash.status === 307 && (dash.headers.get("location") ?? "").includes("/login?next=%2Fdashboard"), `${dash.status} ${dash.headers.get("location")}`);

    const cfg = await json(await get("/api/auth/config"));
    check("auth config reports allowlist mode", cfg.mode === "allowlist", JSON.stringify(cfg));

    const aliceRes = await post("/api/auth/session", { idToken: "fake:u1:alice@example.com:Alice" });
    const alice = cookieFrom(aliceRes);
    check("first allowlisted user gets a session", aliceRes.status === 200 && !!alice, String(aliceRes.status));
    const bobRes = await post("/api/auth/session", { idToken: "fake:u2:bob@example.com:Bob" });
    const bob = cookieFrom(bobRes);
    check("second allowlisted user gets a session", bobRes.status === 200 && !!bob, String(bobRes.status));
    const carolRes = await post("/api/auth/session", { idToken: "fake:u3:carol@example.com:Carol" });
    check("non-allowlisted email is rejected", carolRes.status === 403 && (await json(carolRes)).error === "email_not_allowed", String(carolRes.status));

    const A = { cookie: alice };
    const B = { cookie: bob };
    const d1 = await (await get("/dashboard", { headers: A })).text();
    check("first user is Super Admin", d1.includes("Super Admin"));
    const d2 = await (await get("/dashboard", { headers: A })).text();
    check("first user stays Super Admin on the next request (role cache regression)", d2.includes("Super Admin"));
    const d3 = await (await get("/dashboard", { headers: B })).text();
    check("second user is Viewer", d3.includes("Viewer"));

    const promote = await fetch(base + "/api/roles/u2", {
      method: "PATCH",
      headers: { "content-type": "application/json", ...A },
      body: JSON.stringify({ role: "it-admin" }),
    });
    check("super-admin can promote a user", promote.status === 200, String(promote.status));
    const d4 = await (await get("/dashboard", { headers: B })).text();
    check("promotion is visible immediately and sticks", d4.includes("IT Administrator"));
    const badRole = await fetch(base + "/api/roles/u2", {
      method: "PATCH",
      headers: { "content-type": "application/json", ...A },
      body: JSON.stringify({ role: "god" }),
    });
    check("invalid role is rejected", badRole.status === 400, String(badRole.status));
    const selfRole = await fetch(base + "/api/roles/u1", {
      method: "PATCH",
      headers: { "content-type": "application/json", ...A },
      body: JSON.stringify({ role: "viewer" }),
    });
    check("cannot change your own role", selfRole.status === 400, String(selfRole.status));
    const bobPromotes = await fetch(base + "/api/roles/u1", {
      method: "PATCH",
      headers: { "content-type": "application/json", ...B },
      body: JSON.stringify({ role: "viewer" }),
    });
    check("non super-admin gets 403, not 401", bobPromotes.status === 403, String(bobPromotes.status));
    const anon = await fetch(base + "/api/roles/u1", { method: "PATCH", headers: { "content-type": "application/json" }, body: "{}" });
    check("anonymous gets 401", anon.status === 401, String(anon.status));
    const rolesPage = await get("/dashboard/roles", { headers: B });
    check("non super-admin on roles page is redirected to /dashboard/forbidden (no 500)", rolesPage.status === 307 && (rolesPage.headers.get("location") ?? "").includes("/dashboard/forbidden"), `${rolesPage.status} ${rolesPage.headers.get("location")}`);
    const forbidden = await get("/dashboard/forbidden", { headers: B });
    check("forbidden page renders", forbidden.status === 200 && (await forbidden.text()).includes("do not have access"));

    console.log("\nInput validation");
    {
      const badStatusAlertId = "nonexistent";
      const r1 = await fetch(base + `/api/alerts/${badStatusAlertId}`, { method: "PATCH", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({ status: "not-a-real-status" }) });
      check("alert status must be a known value", r1.status === 400, String(r1.status));
      const alertsRes = await json(await get("/api/alerts", { headers: A }));
      const alert = (alertsRes.alerts ?? [])[0];
      check("credential attempt created an alert", !!alert, JSON.stringify(alertsRes).slice(0, 80));
      if (alert) {
        const r2 = await fetch(base + `/api/alerts/${alert.id}`, { method: "PATCH", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({ status: "investigating" }) });
        check("valid alert status is accepted", r2.status === 200, String(r2.status));
        const one = await json(await get(`/api/alerts/${alert.id}`, { headers: A }));
        check("alert status persisted", one.alert?.status === "investigating", JSON.stringify(one).slice(0, 80));
        const detail = await get(`/dashboard/alerts/${alert.id}`, { headers: A });
        check("alert detail page renders", detail.status === 200 && (await detail.text()).includes("Event attributes"), String(detail.status));
      }
      const b1 = await post("/api/blocklist", { ip: "hello world" }, A);
      check("blocklist rejects a non-IP", b1.status === 400, String(b1.status));
      const b2 = await post("/api/blocklist", { ip: "203.0.113.9", reason: "e2e" }, A);
      check("blocklist accepts a real IP", b2.status === 200, String(b2.status));
      const blockedDecoy = await get("/.env", { headers: { "x-forwarded-for": "203.0.113.9" } });
      check("blocked IP gets 403 from decoys", blockedDecoy.status === 403, String(blockedDecoy.status));
    }

    console.log("\nScanner guard rails");
    {
      // 127.0.0.1 itself is allowed in this run by the test hook; every other
      // loopback, private and internal destination must still be refused.
      for (const url of ["http://[::1]:1/", "http://127.0.0.2/", "http://169.254.169.254/latest/meta-data/", "http://localhost:3000", "http://10.0.0.8/", "http://192.168.1.1/", "http://metadata.google.internal/"]) {
        const r = await post("/api/assets", { name: "x", url }, A);
        check(`asset ${url} is rejected`, r.status === 400, String(r.status));
      }
      const ok = await post("/api/assets", { name: "Public IP", url: "https://1.1.1.1" }, A);
      const created = await json(ok);
      check("public asset is accepted", ok.status === 201 && created.asset?.verified === false && String(created.asset?.verificationToken ?? "").startsWith("sentinel-verify="), String(ok.status));
      if (created.asset) {
        const scan = await post("/api/scans", { assetId: created.asset.id }, A);
        const scanBody = await json(scan);
        check("scan runs and returns findings", scan.status === 200 && Array.isArray(scanBody.scan?.findings), String(scan.status));
        check("unverified asset skips active path probes", !(scanBody.scan?.findings ?? []).some((f) => f.category === "exposure"));
        const verify = await fetch(base + `/api/assets/${created.asset.id}/verify`, { method: "POST", headers: A });
        check("verification fails cleanly without the token", verify.status === 422, String(verify.status));
      }
      const cronNoAuth = await get("/api/cron/scans");
      check("cron endpoint requires the secret", cronNoAuth.status === 401, String(cronNoAuth.status));
      const cron = await get("/api/cron/scans", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
      check("cron endpoint runs with the secret", cron.status === 200, String(cron.status));
    }

    console.log("\nEmbed beacon");
    {
      const proj = await json(await post("/api/v1/projects", { name: "E2E Site", domain: "e2e.example" }, A));
      check("project created with an API key", typeof proj.apiKey === "string" && proj.apiKey.startsWith("bps_"), JSON.stringify(proj).slice(0, 60));
      if (proj.apiKey) {
        const spoof = await post("/api/v1/beacon", { path: "/spoofed", ip: "not-an-ip" }, { "x-sentinel-key": proj.apiKey });
        check("beacon with a bogus reported IP still records", spoof.status === 201, String(spoof.status));
        const reported = await post("/api/v1/beacon", { path: "/reported", ip: "198.51.100.77" }, { "x-sentinel-key": proj.apiKey });
        check("beacon with a valid reported IP records", reported.status === 201, String(reported.status));
        const events = await json(await get("/api/events", { headers: A }));
        const spoofed = (events.events ?? []).find((e) => e.route === "/spoofed");
        const rep = (events.events ?? []).find((e) => e.route === "/reported");
        check("bogus reported IP falls back to the connection IP", spoofed?.metadata?.ipSource === "connection", JSON.stringify(spoofed?.metadata ?? {}).slice(0, 80));
        check("valid reported IP is tagged as reported", rep?.ip === "198.51.100.77" && rep?.metadata?.ipSource === "reported");
        const badKey = await post("/api/v1/beacon", { path: "/x" }, { "x-sentinel-key": "bps_live_nope" });
        check("unknown API key is rejected", badKey.status === 401, String(badKey.status));
      }
    }

    await runVulnerableTargetChecks({ base, get, post, json, check, freePort, headers: A });

    console.log("\nNew built-in traps");
    {
      const xmlGet = await get("/xmlrpc.php");
      check("/xmlrpc.php answers GET like WordPress", xmlGet.status === 405 && (await xmlGet.text()).includes("XML-RPC server accepts POST requests only."), String(xmlGet.status));
      const payload = '<?xml version="1.0"?><methodCall><methodName>wp.getUsersBlogs</methodName><params><param><value><string>admin</string></value></param><param><value><string>Password1</string></value></param></params></methodCall>';
      const xmlPost = await fetch(base + "/xmlrpc.php", { method: "POST", headers: { "content-type": "text/xml", "x-forwarded-for": "203.0.113.88" }, body: payload });
      const xmlBody = await xmlPost.text();
      check("/xmlrpc.php credential attempt gets a 403 fault", xmlPost.status === 200 && xmlBody.includes("<int>403</int>") && xmlBody.includes("Incorrect username or password."), `${xmlPost.status} ${xmlBody.slice(0, 80)}`);
      check("/xmlrpc.php never names the product", !/sentinel/i.test(xmlBody));
      const xmlAlerts = await json(await get("/api/alerts", { headers: A }));
      const xmlAlertList = xmlAlerts.alerts ?? xmlAlerts.items ?? [];
      check("xmlrpc credential attempt raised an alert", Array.isArray(xmlAlertList) && xmlAlertList.some((a) => /xmlrpc/i.test(`${a.title} ${a.source}`)), JSON.stringify(xmlAlertList.slice(0, 2)).slice(0, 120));
      const pma = await get("/phpmyadmin");
      const pmaText = await pma.text();
      check("/phpmyadmin renders the fake phpMyAdmin login", pma.status === 200 && pmaText.includes("phpMyAdmin") && pmaText.includes("pma_username"), String(pma.status));
      check("/phpmyadmin title never carries the product name", !/<title>[^<]*Sentinel/i.test(pmaText), (pmaText.match(/<title>[^<]*<\/title>/) || [""])[0]);
      const pmaPost = await fetch(base + "/api/honeypot/phpmyadmin", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "203.0.113.90" }, body: "pma_username=root&pma_password=toor&server=1" });
      check("phpMyAdmin credential attempt redirects back with err=1", pmaPost.status === 303 && (pmaPost.headers.get("location") ?? "").includes("err=1"), String(pmaPost.status));
      const up = await get("/upload.php");
      check("/upload.php shows an upload form", up.status === 200 && /type="file"/.test(await up.text()), String(up.status));
      const form = new FormData();
      form.append("file", new File(["<?php system($_GET['c']); ?>"], "shell.php", { type: "application/x-php" }));
      const upPost = await fetch(base + "/upload.php", { method: "POST", headers: { "x-forwarded-for": "203.0.113.89" }, body: form });
      const upText = await upPost.text();
      check("/upload.php pretends the upload worked", upPost.status === 200 && upText.includes("uploaded") && upText.includes("shell.php"), `${upPost.status} ${upText.slice(0, 80)}`);
      check("/upload.php never names the product", !/sentinel/i.test(upText));
      const upEvents = await json(await get("/api/events", { headers: A }));
      const upList = upEvents.events ?? [];
      check("webshell drop recorded as a critical honeypot.upload event", upList.some((e) => e.type === "honeypot.upload" && e.severity === "critical" && String(e.message).includes("shell.php")), JSON.stringify(upList.slice(0, 2).map((e) => [e.type, e.severity])).slice(0, 120));
      const robots = await get("/robots.txt");
      const robotsText = await robots.text();
      check("/robots.txt lays the bait trail", robots.status === 200 && robotsText.includes("Disallow: /phpmyadmin") && robotsText.includes("Disallow: /xmlrpc.php"), String(robots.status));
    }

    console.log("\nTripwires");
    {
      const badKind = await post("/api/tripwires", { kind: "sms", label: "x" }, A);
      check("tripwire kind must be known", badKind.status === 400, String(badKind.status));
      const noLabel = await post("/api/tripwires", { kind: "url", label: "  " }, A);
      check("tripwire needs a label", noLabel.status === 400, String(noLabel.status));
      const created = await json(await post("/api/tripwires", { kind: "url", label: "Backup link", memo: "e2e" }, A));
      check("url tripwire is created with a one-time token", typeof created.token === "string" && created.tripwire?.kind === "url" && String(created.url ?? "").endsWith(`/t/${created.token}`), JSON.stringify(created).slice(0, 80));
      const hit = await get(`/t/${created.token}`, { headers: { "x-forwarded-for": "198.51.100.200", referer: "https://paste.example/leak" } });
      check("tripwire link answers 200 in playful mode and marks the trap", hit.status === 200 && hit.headers.get("x-sentinel-trap") === "1", String(hit.status));
      check("tripwire link carries no app CSP", hit.headers.get("content-security-policy") === null);
      const unknown = await get("/t/not-a-real-token-xxxxxxxx");
      check("unknown token answers the same way", unknown.status === 200, String(unknown.status));
      // The recent-events list is cached for 20s; the investigator reads by IP
      // without that cache, so it sees the hit at once.
      const seen = (await json(await get("/api/investigate?ip=198.51.100.200", { headers: A }))).dossier;
      const tripEvent = (seen?.events ?? []).find((e) => e.type === "tripwire.triggered" && e.metadata?.via === "url");
      check("link hit recorded a high severity event with the source and referer", tripEvent?.severity === "high" && tripEvent?.ip === "198.51.100.200" && tripEvent?.metadata?.tripwireLabel === "Backup link" && tripEvent?.metadata?.referer === "https://paste.example/leak", JSON.stringify(tripEvent ?? {}).slice(0, 120));
      check("link hit raised an alert", (seen?.alerts ?? []).some((a) => a.source === "tripwire.triggered"), JSON.stringify(seen?.alerts ?? []).slice(0, 80));
      const list = await json(await get("/api/tripwires", { headers: A }));
      const tw = (list.tripwires ?? []).find((t) => t.id === created.tripwire.id);
      check("tripwire hit counter moved", tw?.hits === 1 && !!tw?.lastHitAt, JSON.stringify(tw ?? {}).slice(0, 80));
      check("token is stored hashed, never in clear", !!tw && !JSON.stringify(tw).includes(created.token));
      const key = await json(await post("/api/tripwires", { kind: "api-key", label: "Leaked key" }, A));
      check("api key tripwire looks like an embed key", typeof key.token === "string" && key.token.startsWith("bps_live_") && key.url === null, JSON.stringify(key).slice(0, 60));
      const use = await post("/api/v1/beacon", { path: "/x" }, { "x-sentinel-key": key.token, "x-forwarded-for": "198.51.100.201" });
      check("using the fake key still gets a plain 401", use.status === 401, String(use.status));
      const seenKey = (await json(await get("/api/investigate?ip=198.51.100.201", { headers: A }))).dossier;
      check("fake key use was recorded as a tripwire event", (seenKey?.events ?? []).some((e) => e.type === "tripwire.triggered" && e.metadata?.via === "beacon" && e.ip === "198.51.100.201"), JSON.stringify(seenKey?.events ?? []).slice(0, 80));
      const notMine = await fetch(base + `/api/tripwires/${created.tripwire.id}`, { method: "DELETE", headers: B });
      check("another user cannot delete the tripwire", notMine.status === 404, String(notMine.status));
      const del = await fetch(base + `/api/tripwires/${created.tripwire.id}`, { method: "DELETE", headers: A });
      check("owner can delete the tripwire", del.status === 200, String(del.status));
      const page = await get("/dashboard/tripwires", { headers: A });
      check("tripwires page renders", page.status === 200 && (await page.text()).includes("Leaked key"), String(page.status));
    }

    console.log("\nIP investigator");
    {
      const junk = await get("/api/investigate?ip=hello", { headers: A });
      check("investigator API rejects junk", junk.status === 400, String(junk.status));
      const anon = await get("/api/investigate?ip=198.51.100.200");
      check("investigator API needs a session", anon.status === 401, String(anon.status));
      const dossier = (await json(await get("/api/investigate?ip=198.51.100.200", { headers: A }))).dossier;
      check("investigator finds the tripwire hit", dossier?.eventCount >= 1 && dossier?.topRoutes?.length >= 1 && dossier?.maxSeverity === "high", JSON.stringify(dossier ?? {}).slice(0, 100));
      check("investigator links the alert it raised", Array.isArray(dossier?.alerts) && dossier.alerts.length >= 1);
      const page = await get("/dashboard/investigate?ip=198.51.100.200", { headers: A });
      const html = await page.text();
      check("investigator page renders the dossier", page.status === 200 && html.includes("198.51.100.200") && html.includes("Tripwire link opened"), String(page.status));
      const junkPage = await get("/dashboard/investigate?ip=not-an-ip", { headers: A });
      check("investigator page explains an invalid address", junkPage.status === 200 && (await junkPage.text()).includes("is not a valid IP address"));
      const empty = await get("/dashboard/investigate", { headers: A });
      check("investigator page renders its search form", empty.status === 200 && (await empty.text()).includes("Look up"));
    }

    console.log("\nIntegrations");
    {
      const anon = await get("/api/integrations");
      check("integrations need a session", anon.status === 401, String(anon.status));
      const put = (body, headers) => fetch(base + "/api/integrations", { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
      const priv = await put({ webhookUrl: "http://127.0.0.1:9/hook", webhookEnabled: true, minSeverity: "high" }, A);
      check("integrations reject a private webhook host", priv.status === 400, String(priv.status));
      const meta = await put({ webhookUrl: "http://169.254.169.254/latest/meta-data/", webhookEnabled: true, minSeverity: "high" }, A);
      check("integrations reject the cloud metadata address", meta.status === 400, String(meta.status));
      const badSev = await put({ webhookUrl: "https://example.com/hook", webhookEnabled: true, minSeverity: "extreme" }, A);
      check("integrations reject an unknown severity", badSev.status === 400, String(badSev.status));
      const ok = await put({ webhookUrl: "https://example.com/hooks/sentinel", webhookEnabled: true, minSeverity: "critical" }, A);
      const saved = await json(ok);
      check("integrations save a public webhook", ok.status === 200 && saved.settings?.webhookUrl === "https://example.com/hooks/sentinel" && saved.settings?.webhookEnabled === true && saved.settings?.minSeverity === "critical", `${ok.status} ${JSON.stringify(saved).slice(0, 80)}`);
      const got = await json(await get("/api/integrations", { headers: A }));
      check("integrations read back with environment status", got.settings?.webhookEnabled === true && Array.isArray(got.environment) && got.environment.some((s) => s.key === "cron" && s.on === true), JSON.stringify(got).slice(0, 100));
      const test = await fetch(base + "/api/integrations/test", { method: "POST", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({ url: "http://10.0.0.8/hook" }) });
      check("test delivery refuses a private url", test.status === 400, String(test.status));
      const page = await get("/dashboard/integrations", { headers: A });
      check("integrations page renders for an administrator", page.status === 200 && (await page.text()).includes("Alert webhook"), String(page.status));
      const off = await put({ webhookUrl: "https://example.com/hooks/sentinel", webhookEnabled: false, minSeverity: "high" }, A);
      check("integrations can be switched off again", off.status === 200 && (await json(off)).settings?.webhookEnabled === false, String(off.status));

      const putMail = (body, headers) => fetch(base + "/api/integrations/email", { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
      const roleBob = (role) => fetch(base + "/api/roles/u2", { method: "PATCH", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({ role }) });
      await roleBob("viewer");
      const mailViewer = await putMail({ emailRecipients: "bob@example.com", emailEnabled: true }, B);
      await roleBob("security-analyst");
      const mailAnalyst = await putMail({ emailRecipients: "bob@example.com", emailEnabled: true }, B);
      const mailAnalystTest = await fetch(base + "/api/integrations/email/test", { method: "POST", headers: { "content-type": "application/json", ...B }, body: JSON.stringify({}) });
      await roleBob("it-admin");
      check("alert email settings are closed to a viewer", mailViewer.status === 403, String(mailViewer.status));
      check("alert email settings and test are closed to a security analyst", mailAnalyst.status === 403 && mailAnalystTest.status === 403, `${mailAnalyst.status} ${mailAnalystTest.status}`);
      const mailBad = await putMail({ emailRecipients: "not an address" }, A);
      check("alert email rejects a malformed address", mailBad.status === 400, String(mailBad.status));
      const mailNone = await putMail({ emailEnabled: true }, A);
      check("alert email cannot be turned on without an address", mailNone.status === 400, String(mailNone.status));
      const mailOk = await putMail({ emailRecipients: " Ops@Example.com, ops@example.com\nalice@example.org ", emailEnabled: true, emailMinSeverity: "low" }, A);
      const mailSaved = await json(mailOk);
      check("alert email saves a clean recipient list", mailOk.status === 200 && JSON.stringify(mailSaved.settings?.emailRecipients) === JSON.stringify(["ops@example.com", "alice@example.org"]) && mailSaved.settings?.emailEnabled === true && mailSaved.settings?.emailMinSeverity === "low", `${mailOk.status} ${JSON.stringify(mailSaved).slice(0, 120)}`);
      const afterHook = await put({ webhookUrl: "https://example.com/hooks/sentinel", webhookEnabled: false, minSeverity: "high" }, A);
      const afterHookBody = await json(afterHook);
      check("saving the webhook card keeps the email card", afterHook.status === 200 && afterHookBody.settings?.emailEnabled === true && afterHookBody.settings?.emailRecipients?.length === 2, JSON.stringify(afterHookBody).slice(0, 120));
      const mailTest = await fetch(base + "/api/integrations/email/test", { method: "POST", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({}) });
      const mailTestBody = await json(mailTest);
      check("email test explains the missing Resend key", mailTest.status === 400 && mailTestBody.error === "missing_key", `${mailTest.status} ${JSON.stringify(mailTestBody).slice(0, 80)}`);
      const mailPage = await get("/dashboard/integrations", { headers: A });
      check("integrations page shows the alert email card", mailPage.status === 200 && (await mailPage.text()).includes("Email is on"), String(mailPage.status));
      const mailOff = await putMail({ emailRecipients: "ops@example.com", emailEnabled: false }, A);
      check("alert email can be switched off again", mailOff.status === 200 && (await json(mailOff)).settings?.emailEnabled === false, String(mailOff.status));

      const putDet = (body, headers) => fetch(base + "/api/detections", { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
      const setBob = (role) => fetch(base + "/api/roles/u2", { method: "PATCH", headers: { "content-type": "application/json", ...A }, body: JSON.stringify({ role }) });
      await setBob("viewer");
      const detViewer = await get("/api/detections", { headers: B });
      await setBob("it-admin");
      check("detections settings are closed to a viewer", detViewer.status === 403, String(detViewer.status));
      const detAdmin = await get("/api/detections", { headers: A });
      const detBody = await json(detAdmin);
      check("detections settings read for an administrator", detAdmin.status === 200 && detBody.settings?.bruteForceThreshold === 5, `${detAdmin.status} ${JSON.stringify(detBody).slice(0, 80)}`);
      const detLow = await putDet({ bruteForceThreshold: 2 }, A);
      check("detections reject a brute force threshold below 3", detLow.status === 400, String(detLow.status));
      const detSave = await putDet({ bruteForceThreshold: 6, bruteForceWindowMin: 10, alertDedupeHours: 6, autoBlockEnabled: null, autoBlockThreshold: 8 }, A);
      const detAfter = await json(await get("/api/detections", { headers: A }));
      check("detections save and read back the new threshold", detSave.status === 200 && detAfter.settings?.bruteForceThreshold === 6, `${detSave.status} ${detAfter.settings?.bruteForceThreshold}`);
      const reset = await putDet({ bruteForceThreshold: 5, bruteForceWindowMin: 10, alertDedupeHours: 6, autoBlockEnabled: null, autoBlockThreshold: 8 }, A);
      const detReset = await json(await get("/api/detections", { headers: A }));
      check("detections return to the defaults", reset.status === 200 && detReset.settings?.bruteForceThreshold === 5, `${reset.status} ${detReset.settings?.bruteForceThreshold}`);
    }

    console.log("\nQuick check");
    {
      const anon = await post("/api/scans/quick", { url: "https://1.1.1.1" });
      check("quick check needs a session", anon.status === 401, String(anon.status));
      const priv = await post("/api/scans/quick", { url: "http://127.0.0.1:1/" }, A);
      check("quick check refuses a private url", priv.status === 400, String(priv.status));
      const missing = await post("/api/scans/quick", {}, A);
      check("quick check needs a url", missing.status === 400, String(missing.status));
      const q = await post("/api/scans/quick", { url: "https://1.1.1.1" }, A);
      const body = await json(q);
      check("quick check returns passive findings without saving", q.status === 200 && Array.isArray(body.check?.findings) && typeof body.check?.score === "number" && body.check?.hostname === "1.1.1.1", `${q.status} ${JSON.stringify(body).slice(0, 80)}`);
      check("quick check never probes sensitive paths", !(body.check?.findings ?? []).some((f) => f.category === "exposure"));
      const scannerPage = await get("/dashboard/scanner", { headers: A });
      check("scanner page shows the quick check", scannerPage.status === 200 && (await scannerPage.text()).includes("Quick check"), String(scannerPage.status));
    }

    console.log("\nLive console");
    {
      const anon = await get("/api/live/feed");
      check("live feed needs a session", anon.status === 401, String(anon.status));
      const first = await json(await get("/api/live/feed?limit=50", { headers: A }));
      const items = first.items ?? [];
      check("live feed returns items newest first", Array.isArray(items) && items.length > 0 && items.every((it, i) => i === 0 || items[i - 1].createdAt >= it.createdAt), String(items.length));
      const newest = items[0]?.createdAt ?? 0;
      await new Promise((r) => setTimeout(r, 5));
      const hit = await get("/.git/HEAD", { headers: { "x-forwarded-for": "198.51.100.91", "user-agent": "e2e-live-check" } });
      check("decoy hit for the live check answers", hit.status === 200, String(hit.status));
      const since = await json(await get(`/api/live/feed?since=${newest}`, { headers: A }));
      const sinceItems = since.items ?? [];
      check("live feed since cursor returns only newer events", sinceItems.length >= 1 && sinceItems.every((it) => it.createdAt > newest) && sinceItems.some((it) => it.ip === "198.51.100.91"), JSON.stringify(sinceItems.map((i) => [i.ip, i.createdAt])).slice(0, 120));
      // The Overview shares the five second snapshot, so let any copy cached by an earlier dashboard visit expire.
      await new Promise((r) => setTimeout(r, 5_200));
      const stats = await json(await get("/api/live/stats", { headers: A }));
      const full = await json(await get("/api/live/feed?limit=200", { headers: A }));
      const hourAgo = (stats.serverTime ?? Date.now()) - 60 * 60_000;
      const inHour = (full.items ?? []).filter((it) => it.createdAt >= hourAgo).length;
      check("live stats count the real last hour", typeof stats.eventsLastHour === "number" && stats.eventsLastHour === inHour, `${stats.eventsLastHour} vs ${inHour}`);
      check("live stats per minute buckets sum to the hour", Array.isArray(stats.perMinute) && stats.perMinute.length === 60 && stats.perMinute.reduce((a, b) => a + b, 0) === stats.eventsLastHour, JSON.stringify(stats.perMinute).slice(0, 80));
      check("live stats threat level is explained", ["calm", "elevated", "critical"].includes(stats.threat?.level) && typeof stats.threat?.reason === "string" && stats.threat.reason.length > 10, JSON.stringify(stats.threat));
      check("live stats carry the operational counters", ["eventsLast24h", "sourcesLastHour", "credentialAttempts24h", "openAlerts", "blockedIps", "decoysArmed", "topSources", "topCountries", "topDecoys", "lastEventAt"].every((k) => k in stats), Object.keys(stats).join(","));
      const hourCounts = new Map();
      for (const it of full.items ?? []) if (it.createdAt >= hourAgo && it.ip) hourCounts.set(it.ip, (hourCounts.get(it.ip) ?? 0) + 1);
      const busiest = Math.max(0, ...hourCounts.values());
      const top = Array.isArray(stats.topSources) ? stats.topSources : [];
      check("live stats top sources are ranked by real counts", top.length > 0 && top.every((s, i) => i === 0 || top[i - 1].count >= s.count) && top[0].count === busiest && hourCounts.get(top[0].ip) === top[0].count, JSON.stringify(top.slice(0, 3)).slice(0, 120));
      check("live stats count the spoofed address as a source", hourCounts.has("198.51.100.91") && stats.sourcesLastHour === hourCounts.size, `${stats.sourcesLastHour} vs ${hourCounts.size}`);
      const page = await get("/dashboard/live", { headers: A });
      check("live console page renders", page.status === 200 && (await page.text()).includes("Live console"), String(page.status));
    }

    console.log("\nBrute force flag");
    {
      const bfIp = "203.0.113.150";
      let last;
      for (let i = 0; i < 6; i++) {
        last = await fetch(base + "/wp-login.php", {
          method: "POST",
          redirect: "manual",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "x-forwarded-for": bfIp,
            "user-agent": "e2e-brute-force",
            referer: base + "/wp-login.php",
          },
          body: `log=admin&pwd=guess${i}`,
        });
        await new Promise((r) => setTimeout(r, 50));
      }
      check("sixth attempt still answers like WordPress", last.status === 303, String(last.status));
      const feed = await json(await get("/api/live/feed?limit=50", { headers: A }));
      const feedItems = feed.items ?? [];
      check("live feed carries the BRUTE FORCE flag", feedItems.some((it) => it.ip === bfIp && (it.flags ?? []).includes("bruteForce")));
      check("a detection.flagged row appears in the stream", feedItems.some((it) => it.type === "detection.flagged" && it.ip === bfIp));
      const alertList = (await json(await get("/api/alerts", { headers: A }))).alerts ?? [];
      const brute = alertList.filter((a) => a.source === "detection" && a.ip === bfIp);
      check("exactly one brute force alert", brute.length === 1 && /^Brute force against \/wp-login\.php from 203\.0\.113\.150 \(6 attempts in \d+ min\)$/.test(brute[0].title), JSON.stringify(brute.map((b) => b.title)));
      check("no per attempt alert after the flag", alertList.filter((a) => a.source === "honeypot.credentials" && a.ip === bfIp).length === 4);
      const dossier = await (await get(`/dashboard/investigate?ip=${bfIp}`, { headers: A })).text();
      check("investigator shows the flag", dossier.includes("BRUTE FORCE"));
      // The decoy page lists a trap's events by route, so the credential posts
      // must be stored under the trap path to show up there.
      const traps = (await json(await get("/api/honeypots", { headers: A }))).traps ?? [];
      const wpTrap = traps.find((t) => t.path === "/honeypot/wp-login");
      const trapPage = wpTrap ? await get(`/dashboard/honeypots/${wpTrap.id}`, { headers: A }) : null;
      const trapHtml = trapPage ? (await trapPage.text()).replace(/<!-- -->/g, "") : "";
      const bfRow = new RegExp(`${bfIp.replace(/[.]/g, "[.]")}<div[^>]*>tried: ([^<]*)</div></td><td[^>]*>[0-9]+</td><td[^>]*>([0-9]+)</td>`).exec(trapHtml);
      check("the WordPress trap page shows the six credential attempts and the username tried", trapPage?.status === 200 && bfRow?.[2] === "6" && (bfRow?.[1] ?? "").split(", ").includes("admin"), bfRow ? bfRow[0].slice(0, 160) : `${trapPage?.status ?? "no trap"}, row missing`);
    }

    console.log("\nParallel brute force");
    {
      // Brute force tools post in parallel threads; the attempts must all
      // count and still raise a single alert.
      const parIp = "203.0.113.152";
      const posts = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          fetch(base + "/wp-login.php", {
            method: "POST",
            redirect: "manual",
            headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": parIp, "user-agent": "e2e-parallel" },
            body: `log=admin&pwd=parallel${i}`,
          }),
        ),
      );
      check("eight parallel attempts all answer like WordPress", posts.every((r) => r.status === 303), posts.map((r) => r.status).join(","));
      const parAlerts = ((await json(await get("/api/alerts", { headers: A }))).alerts ?? []).filter((a) => a.source === "detection" && a.ip === parIp);
      const parCount = Number(/^Brute force against \/wp-login\.php from 203\.0\.113\.152 \(([0-9]+) attempts in [0-9]+ min\)$/.exec(parAlerts[0]?.title ?? "")?.[1] ?? 0);
      check("parallel attempts raise exactly one brute force alert counting at least the threshold", parAlerts.length === 1 && parCount >= 5, JSON.stringify(parAlerts.map((a) => a.title)));
    }

    console.log("\nSign in failure beacon");
    {
      // Any site can make a browser send a simple POST; only a same origin
      // JSON beacon may count a failure against an address.
      const beaconIp = "203.0.113.153";
      const send = (headers, body) => fetch(base + "/api/auth/failure", { method: "POST", headers: { "x-forwarded-for": beaconIp, ...headers }, body });
      const bare = await send({}, new TextEncoder().encode("{}"));
      const plain = await send({ "content-type": "text/plain" }, "{}");
      const crossSite = await send({ "content-type": "application/json", origin: "https://elsewhere.example" }, "{}");
      check("the beacon refuses a body with no content type or text/plain", bare.status === 415 && plain.status === 415, `${bare.status} ${plain.status}`);
      check("the beacon refuses JSON from another origin", crossSite.status === 403, String(crossSite.status));
      const refusedEvents = ((await json(await get("/api/events", { headers: A }))).events ?? []).filter((e) => e.ip === beaconIp);
      check("a refused beacon records nothing", refusedEvents.length === 0, JSON.stringify(refusedEvents.map((e) => e.type)));
      const ok = await send({ "content-type": "application/json", origin: base }, "{}");
      const counted = ((await json(await get("/api/events", { headers: A }))).events ?? []).filter((e) => e.ip === beaconIp);
      check("the sign in page's own JSON beacon still counts a failure", ok.status === 202 && counted.length === 1 && counted[0].type === "auth.login.failure", `${ok.status} ${JSON.stringify(counted.map((e) => e.type))}`);
    }

    console.log("\nFlood detection");
    {
      const floodIp = "203.0.113.151";
      for (let b = 0; b < 6; b++) {
        await Promise.all(
          Array.from({ length: 25 }, () => get("/.env", { headers: { "x-forwarded-for": floodIp, "user-agent": "e2e-flood" } })),
        );
      }
      await new Promise((r) => setTimeout(r, 1_500));
      const evs = (await json(await get("/api/events", { headers: A }))).events ?? [];
      check("flood.detected event recorded", evs.some((e) => e.type === "flood.detected" && e.ip === floodIp));
      const alerts2 = (await json(await get("/api/alerts", { headers: A }))).alerts ?? [];
      const floodAlerts = alerts2.filter((a) => a.source === "detection" && a.ip === floodIp);
      check("one flood alert", floodAlerts.length === 1 && floodAlerts[0].title.startsWith("HTTP flood on /.env:"), JSON.stringify(floodAlerts.map((f) => f.title)));
      // The stats snapshot is cached for five seconds, so let any earlier copy expire.
      await new Promise((r) => setTimeout(r, 5_200));
      const stormStats = await json(await get("/api/live/stats", { headers: A }));
      check("stats report the storm", stormStats.storm?.active === true && (stormStats.storm?.ips ?? []).some((f) => f.ip === floodIp), JSON.stringify(stormStats.storm).slice(0, 160));
      const wrong = await post("/api/internal/flood", { ip: "203.0.113.9", count: 500, topPaths: ["/"] }, { "x-internal-secret": "nope" });
      check("a wrong internal secret is refused", wrong.status === 401, String(wrong.status));
    }

    console.log("\nSign-out revocation");
    {
      const before = await get("/api/events", { headers: B });
      check("session works before sign-out", before.status === 200, String(before.status));
      const out = await fetch(base + "/api/auth/session", { method: "DELETE", headers: B });
      check("sign-out succeeds", out.status === 200, String(out.status));
      const after = await get("/api/events", { headers: B });
      check("old cookie is rejected after sign-out", after.status === 401, String(after.status));
    }

    console.log("\nLogin rate limit");
    {
      let sawLimit = false;
      for (let i = 0; i < 12 && !sawLimit; i += 1) {
        const r = await post("/api/auth/session", { idToken: "garbage" });
        if (r.status === 429) sawLimit = true;
      }
      check("session endpoint rate limits repeated attempts", sawLimit);
    }
  } catch (err) {
    failures.push(`harness error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await stop();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
    console.log("\nServer log (tail):\n" + serverLog.split("\n").slice(-40).join("\n"));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
