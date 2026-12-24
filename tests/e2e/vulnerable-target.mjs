/**
 * End-to-end section: point Sentinel at a deliberately vulnerable mock site
 * and prove the whole loop works: asset ownership verification, the scanner's
 * passive and active checks, the Embed API beacon path from a customer site,
 * the dashboard pages that show the results, and automatic blocking of an IP
 * that keeps poking the built-in decoys.
 *
 * Needs the server started with SENTINEL_SCAN_ALLOW_LOOPBACK=1 (fake mode
 * only) so the scanner may reach the mock site on 127.0.0.1, and
 * AUTO_BLOCK_ENABLED=true for the auto-block checks.
 */
import { startVulnerableSite } from "./vulnerable-site.mjs";

const EXPECTED_FINDINGS = [
  "Non-HTTPS endpoint",
  "Missing Strict-Transport-Security (HSTS)",
  "Missing Content-Security-Policy",
  "Missing X-Content-Type-Options",
  "Missing clickjacking protection",
  "Missing Referrer-Policy",
  "Missing Permissions-Policy",
  "Cookie missing Secure flag",
  "Cookie missing HttpOnly flag",
  "Cookie missing SameSite attribute",
  "Insecure CORS configuration",
  "Server header reveals version",
  "X-Powered-By header present",
  "Exposed sensitive path: /.env",
  "Exposed sensitive path: /.git/HEAD",
  "Exposed sensitive path: /phpinfo.php",
  "Exposed sensitive path: /server-status",
  "Exposed sensitive path: /wp-admin/",
];

export async function runVulnerableTargetChecks({ base, get, post, json, check, freePort, headers }) {
  const site = await startVulnerableSite({ port: await freePort() });
  try {
    console.log("\nVulnerable target: ownership and scanner");
    const createdRes = await post("/api/assets", { name: "Acme Plumbing (mock)", url: site.origin }, headers);
    const created = await json(createdRes);
    const asset = created.asset;
    check("loopback mock site is accepted as an asset (test hook)", createdRes.status === 201 && !!asset?.id, String(createdRes.status));
    if (!asset) return;

    const early = await json(await post("/api/scans", { assetId: asset.id }, headers));
    check("unverified mock asset gets passive findings only", Array.isArray(early.scan?.findings) && !early.scan.findings.some((f) => f.category === "exposure"));

    site.config.verifyToken = asset.verificationToken;
    const verify = await fetch(base + `/api/assets/${asset.id}/verify`, { method: "POST", headers });
    const verifyBody = await json(verify);
    check("ownership verified through /.well-known/sentinel-verify.txt", verify.status === 200 && verifyBody.ok === true && verifyBody.via === "http", `${verify.status} ${JSON.stringify(verifyBody).slice(0, 80)}`);

    const scanRes = await post("/api/scans", { assetId: asset.id }, headers);
    const scan = (await json(scanRes)).scan;
    check("scan of the verified mock site completes", scanRes.status === 200 && Array.isArray(scan?.findings), String(scanRes.status));
    const titles = (scan?.findings ?? []).map((f) => f.title);
    for (const title of EXPECTED_FINDINGS) {
      check(`scanner finds: ${title}`, titles.includes(title));
    }
    check("no false positive: a plain-wildcard CORS finding is not added on top of the credentials one", !titles.includes("Wildcard CORS origin"));
    check("scan severity is critical", scan?.severity === "critical", String(scan?.severity));
    check("risk score saturates at 100", scan?.score === 100, String(scan?.score));
    check("server fingerprint is recorded", scan?.serverHeader === "Apache/2.4.29 (Ubuntu)" && scan?.poweredByHeader === "PHP/7.2.24", `${scan?.serverHeader} / ${scan?.poweredByHeader}`);
    check("exposed-path findings are critical", (scan?.findings ?? []).filter((f) => f.category === "exposure").every((f) => f.severity === "critical"));

    const assetsAfter = await json(await get("/api/assets", { headers }));
    const stored = (assetsAfter.assets ?? []).find((a) => a.id === asset.id);
    check("asset remembers its last score and severity", stored?.verified === true && stored?.lastScore === 100 && stored?.lastSeverity === "critical", JSON.stringify(stored ?? {}).slice(0, 120));

    if (scan?.id) {
      const page = await get(`/dashboard/scanner/${scan.id}`, { headers });
      const html = await page.text();
      check("scan detail page renders the findings", page.status === 200 && html.includes("Exposed sensitive path: /.env") && html.includes("Missing Strict-Transport-Security (HSTS)"), String(page.status));
      check("scan detail page shows the recommendation for the leak", html.includes("Remove or restrict access to /.env"));
    }
    const scannerPage = await (await get("/dashboard/scanner", { headers })).text();
    check("scanner page lists the mock asset as verified with its score", scannerPage.includes("Acme Plumbing (mock)") && scannerPage.includes("Verified"));

    console.log("\nVulnerable target: Embed API from the customer site");
    const projRes = await post("/api/v1/projects", { name: "Acme Plumbing", domain: "127.0.0.1" }, headers);
    const proj = await json(projRes);
    check("embed project created", projRes.status === 201 && typeof proj.apiKey === "string", String(projRes.status));
    site.config.beacon = { url: base, apiKey: proj.apiKey };

    const attempts = [
      ["admin", ["Pass", "word", "123"].join(""), "198.51.100.23", "sqlmap/1.7.2"],
      ["editor", ["let", "me", "in"].join(""), "198.51.100.24", "python-requests/2.31"],
    ];
    for (const [user, pass, ip, ua] of attempts) {
      const r = await fetch(site.origin + "/wp-login.php", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": ip, "user-agent": ua },
        body: `log=${encodeURIComponent(user)}&pwd=${encodeURIComponent(pass)}`,
      });
      check(`mock site answers the login attempt by ${user} like WordPress`, r.status === 200 && (await r.text()).includes("login_error"), String(r.status));
    }
    check("mock site forwarded both attempts to the beacon and both were recorded", site.beaconResults.length === 2 && site.beaconResults.every((b) => b.status === 201 && b.body.severity === "high"), JSON.stringify(site.beaconResults).slice(0, 160));

    const events = await json(await get("/api/events", { headers }));
    const embedded = (events.events ?? []).filter((e) => e.metadata?.embedded === true && e.route === "/wp-login.php");
    check("both embedded credential attempts show up as events right away", embedded.length === 2 && embedded.every((e) => e.type === "honeypot.credentials" && e.severity === "high"), String(embedded.length));
    check("events carry the attacker IP reported by the customer site", embedded.some((e) => e.ip === "198.51.100.23" && e.metadata?.ipSource === "reported"));
    check("events keep the username and the attacker user agent", embedded.some((e) => e.metadata?.username === "admin" && (e.userAgent ?? "").startsWith("sqlmap")));
    check("passwords never reach Sentinel", !JSON.stringify(events).includes(attempts[0][1]) && !JSON.stringify(events).includes(attempts[1][1]));

    const alerts = await json(await get("/api/alerts", { headers }));
    const alert = (alerts.alerts ?? []).find((a) => a.source === "honeypot.credentials" && a.title.includes("/wp-login.php") && a.title.includes("admin"));
    check("embedded credential attempt raised an open alert", !!alert && alert.status === "open" && alert.severity === "high");

    const overview = await (await get("/dashboard", { headers })).text();
    check("overview shows the new alert without waiting for a cache to expire", overview.includes("Embedded honeypot credential attempt on /wp-login.php: admin"));
    if (alert) {
      const detail = await get(`/dashboard/alerts/${alert.id}`, { headers });
      const html = await detail.text();
      check("alert detail page shows the attacker IP and the project", detail.status === 200 && html.includes("198.51.100.23") && html.includes("Acme Plumbing"), String(detail.status));
    }
    const projectPage = await (await get(`/dashboard/projects/${proj.project?.id}`, { headers })).text();
    check("project page shows the attacker IP", projectPage.includes("198.51.100.23"));

    console.log("\nVulnerable target: auto-block after repeated decoy hits");
    const attacker = "198.51.100.66";
    const xff = { "x-forwarded-for": attacker, "user-agent": "Nikto/2.1.6" };
    const h1 = await get("/.env", { headers: xff });
    const h2 = await fetch(base + "/api/honeypot/wp-login", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", ...xff },
      body: "log=root&pwd=toor",
    });
    const h3 = await get("/api/honeypot/v1/users", { headers: xff });
    check("decoys keep answering while the attacker is being counted", h1.status === 200 && h2.status === 303 && h3.status === 500, `${h1.status} ${h2.status} ${h3.status}`);
    const blocks = await json(await get("/api/blocklist", { headers }));
    const block = (blocks.blocks ?? []).find((b) => b.ip === attacker);
    check("three decoy hits within the hour auto-block the attacker", !!block && block.source === "auto.honeypot.flood", JSON.stringify(block ?? {}).slice(0, 120));
    const after = await get("/.env", { headers: xff });
    check("auto-blocked IP is refused by the decoys", after.status === 403, String(after.status));
    check("the harness's own loopback address was never auto-blocked", !(blocks.blocks ?? []).some((b) => b.ip === "127.0.0.1" || b.ip === "::1"));
    const blocklistPage = await (await get("/dashboard/blocklist", { headers })).text();
    check("blocklist page shows the automatic block", blocklistPage.includes(attacker) && blocklistPage.includes("honeypot triggers"));
  } finally {
    await site.close();
  }
}
