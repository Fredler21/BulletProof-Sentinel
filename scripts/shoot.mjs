/**
 * Visual sweep: boots a production build with the fake Firebase, signs in with
 * a fake token, then loads every console page at four sizes in both shifts.
 * It records console errors, uncaught page errors and horizontal overflow,
 * checks that the page was not redirected (a lost session lands on /login)
 * and that the last icon rail link can be reached wherever the rail shows,
 * saves a full page screenshot of each, prints a table and exits 1 on any
 * failure. Run `npm run build` first.
 *
 *   npm run shoot
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import puppeteer from "puppeteer";

const require = createRequire(import.meta.url);
const NEXT_BIN = require.resolve("next/dist/bin/next");
const CRON_SECRET = "shoot-cron-secret";
const INTERNAL_SECRET = "shoot-internal-secret";
const OUT_DIR = path.join("tests", "visual", "out");

const PAGES = [
  "/",
  "/login",
  "/dashboard",
  "/dashboard/live",
  "/dashboard/alerts",
  "/dashboard/events",
  "/dashboard/incidents",
  "/dashboard/honeypots",
  "/dashboard/tripwires",
  "/dashboard/blocklist",
  "/dashboard/scanner",
  "/dashboard/investigate?ip=203.0.113.5",
  "/dashboard/integrations",
];
const SIZES = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1440, height: 900 },
];
const SHIFTS = [
  { name: "dark", cookie: "dark" },
  { name: "light", cookie: "light" },
];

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

function cookieValueFrom(res) {
  const raw = res.headers.get("set-cookie") ?? "";
  const m = /__sentinel_session=([^;]*)/.exec(raw);
  return m ? m[1] : null;
}

const slug = (p) => (p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=]/g, "-"));

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      SENTINEL_FAKE_FIREBASE: "1",
      SENTINEL_ALLOWED_EMAILS: "alice@example.com,bob@example.com,ops@example.com",
      CRON_SECRET,
      INTERNAL_SECRET,
      NEXT_TELEMETRY_DISABLED: "1",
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

  const rows = [];
  let browser;
  try {
    await waitFor(`${base}/`);
    const auth = await fetch(`${base}/api/auth/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: "fake:shoot:ops@example.com:Ops" }),
    });
    const session = cookieValueFrom(auth);
    if (auth.status !== 200 || !session) throw new Error(`sign in failed with status ${auth.status}`);

    await mkdir(OUT_DIR, { recursive: true });
    browser = await puppeteer.launch({ headless: true });
    const page = await browser.newPage();

    let errors = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    });

    for (const shift of SHIFTS) {
      for (const size of SIZES) {
        for (const p of PAGES) {
          // Leave the previous page first: resizing it shows other links, and
          // their prefetches would run while the session cookie is swapped.
          await page.goto("about:blank");
          await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1 });
          await page.deleteCookie(
            { name: "sentinel-theme", url: base },
            { name: "__sentinel_session", url: base },
          );
          await page.setCookie(
            { name: "sentinel-theme", value: shift.cookie, domain: "127.0.0.1", path: "/" },
            { name: "__sentinel_session", value: session, domain: "127.0.0.1", path: "/" },
          );
          errors = [];
          // The live console polls every 3 seconds, so the network may never
          // go idle: wait for network idle, and if that times out fall back to
          // a settled load plus a short pause.
          try {
            await page.goto(base + p, { waitUntil: "networkidle0", timeout: 30_000 });
          } catch {
            await page.goto(base + p, { waitUntil: "load", timeout: 30_000 });
            await new Promise((r) => setTimeout(r, 1500));
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
          );
          // Every page is visited with a session, so none may redirect.
          const finalUrl = new URL(page.url());
          const urlOk = finalUrl.pathname + finalUrl.search === p;
          // Where the rail is visible, its last link must be on screen or the
          // list must scroll to it.
          const railOk = await page.evaluate(() => {
            const nav = document.querySelector('aside[aria-label="Console navigation"] nav');
            if (!nav || nav.getClientRects().length === 0) return true;
            const links = nav.querySelectorAll("a");
            const last = links[links.length - 1];
            if (!last) return false;
            if (last.getBoundingClientRect().bottom <= window.innerHeight) return true;
            const oy = getComputedStyle(nav).overflowY;
            return nav.scrollHeight > nav.clientHeight && (oy === "auto" || oy === "scroll");
          });
          await page.screenshot({
            path: path.join(OUT_DIR, `${slug(p)}-${size.width}-${shift.name}.png`),
            fullPage: true,
          });
          rows.push({ page: p, width: size.width, shift: shift.name, errors: [...errors], overflow, urlOk, finalUrl: finalUrl.pathname + finalUrl.search, railOk });
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    await stop();
  }

  const pad = (s, n) => String(s).padEnd(n);
  console.log(`\n${pad("page", 40)}${pad("width", 7)}${pad("shift", 7)}${pad("errors", 8)}${pad("overflow", 10)}${pad("url", 6)}rail`);
  for (const r of rows) {
    console.log(`${pad(r.page, 40)}${pad(r.width, 7)}${pad(r.shift, 7)}${pad(r.errors.length, 8)}${pad(r.overflow ? "YES" : "no", 10)}${pad(r.urlOk ? "ok" : "MOVED", 6)}${r.railOk ? "ok" : "CUT"}`);
  }
  const bad = rows.filter((r) => r.errors.length > 0 || r.overflow || !r.urlOk || !r.railOk);
  for (const r of bad) {
    for (const e of r.errors) console.log(`  ${r.page} ${r.width} ${r.shift}: ${e}`);
    if (!r.urlOk) console.log(`  ${r.page} ${r.width} ${r.shift}: landed on ${r.finalUrl}`);
    if (!r.railOk) console.log(`  ${r.page} ${r.width} ${r.shift}: the last rail link cannot be reached`);
  }
  console.log(`\n${rows.length} screenshots, ${bad.length} with errors, overflow, a redirect or a cut off rail`);
  if (rows.length === 0 || bad.length > 0) {
    if (bad.length > 0 && serverLog.includes("Error")) console.log("\nserver log tail:\n" + serverLog.slice(-1500));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
