# Bulletproof Sentinel

<p align="left">
  <img alt="Cybersecurity" src="https://img.shields.io/badge/Cybersecurity-0F172A?style=flat-square&logo=hackthebox&logoColor=9BE15D&labelColor=0F172A" />
  <img alt="Honeypot" src="https://img.shields.io/badge/Honeypot-1E1B4B?style=flat-square&logo=hackaday&logoColor=FBBF24&labelColor=1E1B4B" />
  <img alt="Privacy" src="https://img.shields.io/badge/Privacy%20First-0F172A?style=flat-square&logo=tor-project&logoColor=A78BFA&labelColor=0F172A" />
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js%2015-0F172A?style=flat-square&logo=nextdotjs&logoColor=white&labelColor=0F172A" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-0F172A?style=flat-square&logo=typescript&logoColor=3B82F6&labelColor=0F172A" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind%20CSS-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8&labelColor=0F172A" />
  <img alt="Firebase" src="https://img.shields.io/badge/Firebase-0F172A?style=flat-square&logo=firebase&logoColor=FFCA28&labelColor=0F172A" />
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-0F172A?style=flat-square&logo=vercel&logoColor=white&labelColor=0F172A" />
  <img alt="Status" src="https://img.shields.io/badge/Status-Active-22C55E?style=flat-square&labelColor=0F172A" />
  <img alt="License: Proprietary" src="https://img.shields.io/badge/License-Proprietary-EF4444?style=flat-square&labelColor=0F172A" />
</p>

A modern cyber defense platform that detects, deceives, and documents attackers in real time.

Stack: **Next.js 15 (App Router), TypeScript, Tailwind CSS, Firebase Auth, Firestore, Vercel.**

## Introducing Bulletproof Sentinel

I am proud to introduce **Bulletproof Sentinel**, a project I designed and built from the ground up. It is a modern security platform that catches attackers in the act, records what they do, and helps the operator respond fast.

### Why I built it myself

Most security tools you can download today have one big problem. Attackers already know how they work. Public honeypots, default firewall rules, and well known scanners all leave small clues that experienced hackers learn to spot in seconds. Once they recognize the tool, they simply walk around it.

I built Bulletproof Sentinel to fix that. Because the code, the decoys, and the detection logic are all custom, attackers cannot rely on the usual tricks to bypass it. In stealth mode the decoys carry no branding at all, so even a careful attacker only sees a leaky server.

### What it does

* Catches attackers using realistic decoys that look like real production systems.
* Records every interaction, including IP address, browser fingerprint, location, and timing.
* Generates real time alerts and ranks them by severity so the operator focuses on what matters.
* Uses AI to explain incidents in plain language and suggest the right defensive action.
* Provides a live operations console so defenders can watch attacks unfold the moment they begin.

### Who it is for

Security engineers, SOC analysts, indie developers protecting their own apps, and small teams that need strong detection without paying for a heavy enterprise platform.

This is more than a portfolio project. It is a working defensive tool built on a simple idea: the best security tools are the ones attackers have not seen before.

## Screenshots

<p align="center">
  <img src="Live%20Console.png" alt="Live Console" width="100%" />
  <br/><em>Live Console: real time stream of security events.</em>
</p>

**About this view:** The Live Console is the operator’s main screen. Every login attempt, every probe, and every honeypot hit shows up the moment it happens. Each row tells you who is knocking, where they are coming from, what they are trying to reach, and how serious it looks. It is the fastest way to spot an attack while it is still in progress.

---

<p align="center">
  <img src="Honeypot.png" alt="Honeypot Dashboard" width="100%" />
  <br/><em>Honeypot Dashboard: deployed traps and attacker activity.</em>
</p>

**About this view:** The Honeypot Dashboard is the control room for all the decoys. It shows which traps are active, how many times each one has been triggered, and who interacted with them. Anyone who lands here is doing something they should not be doing, so this view gives a very clean signal of real malicious intent.

---

<p align="center">
  <img src="Fake%20Admin%20Panel.png" alt="Fake Admin Panel" width="100%" />
  <br/><em>Fake Admin Panel: a decoy login built to attract attackers.</em>
</p>

**About this view:** This is one of the deployed decoys. It looks like a normal admin login page, but no one can ever sign in. Every attempt is captured, the attacker’s details are recorded, and a high severity alert is created right away. It is a safe and effective way to learn who is targeting the system and how.

---

<p align="center">
  <img src="Fake%20Word-Press%20page.png" alt="Fake WordPress Page" width="100%" />
  <br/><em>Fake WordPress Login: a trap designed to catch automated scanners.</em>
</p>

**About this view:** This decoy looks exactly like a normal WordPress login page. Automated bots scan the internet for these every day, so any visitor here is almost certainly a scanner or an attacker. The trap quietly logs the attempt, fingerprints the visitor, and sends the data to the alert center for review.

## Summary of what is built

The platform currently includes:

* Secure user authentication with session cookies, closed sign-ups by default, an email allowlist, and sign-out that revokes the session everywhere.
* Role based access (Viewer, IT Administrator, Security Analyst, Super Admin). The first operator becomes Super Admin; pages a role cannot see redirect to a friendly 403 instead of an error.
* A protected security dashboard with stats, recent events, and open alerts.
* A full event logging system that records every meaningful action, with automatic expiry of old events.
* A custom honeypot engine with several realistic decoys, a playful mode for demos and a stealth mode for production.
* An alert center where high and critical events can be reviewed, assigned, annotated and acknowledged, with related events from the same address.
* A website scanner that checks security headers, cookies, CORS, TLS certificate expiry and exposed files, with ownership verification before any active probing and a daily scheduled run.
* Optional webhook notifications (Slack, Discord, Teams or any JSON endpoint) for new high and critical alerts.
* Optional alert email through Resend: one message per alert, with links to the alert and to the attacker, capped at 60 an hour.
* AI assisted analysis that helps explain incidents and recommend next steps.
* A live operations console for real time monitoring.
* Security headers and a nonce based Content Security Policy on every app page.
* Unit tests, an end-to-end suite that runs without Firebase credentials, and a GitHub Actions pipeline.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in the Firebase values
npm run dev
```

1. Create a Firebase project with Authentication (Email/Password and Google) and Firestore.
2. Paste the web app config into the `NEXT_PUBLIC_FIREBASE_*` variables and a service account JSON into `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Put your own email in `SENTINEL_SUPER_ADMINS`. That address can always sign in and is promoted to Super Admin automatically.
4. Deploy the Firestore rules and the composite indexes the queries need:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

The indexes file also enables the TTL policy on `security_events.expiresAt`, so old events are deleted by Firestore for free. Per address activity documents carry the same kind of field, so enable a TTL policy on `ip_activity.expiresAt` the same way (in the Firebase console, or with a matching entry in the indexes file); a quiet address is then forgotten 30 days after it was last seen.

## Who can sign in

Sign-ups are closed by default. Only existing operators, the addresses in `SENTINEL_SUPER_ADMINS`, and the very first user of a fresh deployment can create a session. Two switches change that:

* `SENTINEL_ALLOWED_EMAILS`: a comma separated allowlist. When set, only those addresses can sign in or sign up.
* `SENTINEL_OPEN_SIGNUP=true`: anyone with a Firebase account can sign up (fine for demos, not for production).

Super Admins change roles from the User Roles page. Nobody can change their own role.

## Honeypot modes

The decoys live on the paths scanners try first: `/admin`, `/wp-login.php`, `/.env`, `/.git/config`, `/phpmyadmin`, `/actuator/env`, `/graphql`, `/backup.sql` and more (see `src/lib/honeypotPaths.ts`).

Seven built-in traps are registered on first run and show up on the Honeypots page with their own hit counters:

* Fake Admin Portal at `/admin`, `/administrator`, `/login.php` and friends. A believable admin sign-in that records every credential pair tried.
* Hidden WP Path at `/wp-login.php` and `/wp-admin`. A WordPress login for brute force bots.
* WordPress XML-RPC at `/xmlrpc.php`. Answers exactly like WordPress and reads the username out of `wp.getUsersBlogs` and `system.multicall` payloads, which is how most WordPress brute forcing happens today.
* Database Admin Login at `/phpmyadmin`, `/pma`, `/mysql` and `/dbadmin`. A phpMyAdmin sign-in that captures database credential attempts.
* File Upload Trap at `/upload.php`, `/upload` and `/api/upload`. Accepts the file, records its name, size and SHA-256, throws the content away and reports a critical webshell drop attempt.
* Fake API Endpoint at `/api/honeypot/v1/users`. Returns realistic database errors.
* Decoy Files and Probes. Leaked looking `.env`, `.git`, config, backup, actuator and GraphQL responses on 25 scanner paths.

`/robots.txt` is a bait trail: it disallows the decoy paths, so honest crawlers stay away while anyone mining robots.txt for hidden areas walks straight into them.

* Playful mode (default): decoys taunt the visitor and announce the trap with `X-Sentinel-*` headers. Good for demos.
* Stealth mode (`HONEYPOT_STEALTH=true`): decoys look like real leaked files and real error pages, with no Sentinel branding anywhere. Use this in production so an attacker cannot tell they were caught.

The three decoy logins are plain HTML documents served by route handlers, not React pages: no framework payload, no utility classes and no router tree, and nothing in the markup names the product. Their forms post to the public path a real install would use (`/wp-login.php`, `/admin`, `/phpmyadmin/index.php`) and bounce back with the error message the real software shows. The e2e run asserts that none of them mention the product or the word honeypot anywhere in their HTML.

Logged in operators are never recorded when they visit a decoy, so you can test freely. Trap hits are deduplicated per address for ten minutes and rate limited to six per minute per address so a scanner cannot burn your Firestore quota. If Firestore is down the decoys still answer; only the logging is skipped.

## Scanner

Any public URL can be added, but private, loopback, link-local and cloud metadata addresses are refused, and the host is re-resolved before every scan. Active probing of sensitive paths (`/.env`, `/.git/HEAD`, `/wp-admin/`, `/phpinfo.php`, `/server-status`) only runs on assets whose ownership you have verified, either with a DNS TXT record on `_sentinel.<host>` or a file at `/.well-known/sentinel-verify.txt` containing the token shown in the dashboard.

A daily cron (see `vercel.json`) calls `/api/cron/scans` with `Authorization: Bearer $CRON_SECRET` and rescans up to five assets that have not been checked in the last twenty hours. Any scheduler can call the same endpoint.

## Alert notifications

Set `ALERT_WEBHOOK_URL` to a Slack, Discord, Teams or generic JSON webhook and every new alert at or above `ALERT_WEBHOOK_MIN_SEVERITY` (default `high`) is posted there, with a link back to the dashboard when `SENTINEL_PUBLIC_URL` is set. Brute force and flood detections raise their own alert and go through the same webhook, one alert per address instead of one per attempt.

Alert email works from the same hook. Set `RESEND_API_KEY` (and `ALERT_EMAIL_FROM`, a sender on a domain verified in Resend), then on the Integrations page add up to five recipients, pick the lowest severity (default low, so every alert) and turn email on. Each alert becomes one message with the severity, the address, what it touched and two links, open the alert and investigate the address. Delivery is capped at 60 emails an hour per server instance; past that, alerts are held and the first email of the next hour says how many. A mail failure is logged and never stops the alert from being recorded.

Flood detection runs in the edge middleware, which reports to `/api/internal/flood` over a shared secret. Set `INTERNAL_SECRET` to that secret (it falls back to `CRON_SECRET` when empty) and `FLOOD_PER_IP_PER_MIN` to the number of requests one address may make in a minute before it counts as a flood (default 120). The flood counter identifies clients the same way as the rest of the app: on Vercel from the platform headers, elsewhere from `X-Forwarded-For` (then `X-Real-IP`) unless `TRUST_FORWARDED_FOR=false`.

On Vercel the platform sets the client address itself, so none of what follows applies. A self hosted install must sit behind a reverse proxy that overwrites `X-Forwarded-For` (rather than appending to it) or sets `X-Real-IP` itself. Without one, anyone can write those headers, and every per address feature (flood detection, the brute force flag, auto block and the per address rate limits) can be dodged or pointed at an innocent address. `TRUST_FORWARDED_FOR=false` reads neither header and turns per address detection off entirely, which is the safe choice when the app is reached directly. The proxy must also pass the original `Host` header or set `X-Forwarded-Host`, so a browser that sends no `Sec-Fetch-Site` still has its sign in failure beacon recognised as coming from the console itself.

## Testing

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # unit tests (vitest)
npm run build
npm run test:e2e    # starts the production build with an in-memory Firebase and exercises every flow
npm run shoot       # screenshot sweep of every page, both shifts and four screen sizes
```

The end-to-end run also boots a deliberately vulnerable mock site (a fake PHP and WordPress install with a leaked `.env`, open CORS and no security headers) on loopback, registers it as a verified asset, scans it and checks that the scanner reports every weakness. The honeypot and Embed API paths are hit from spoofed addresses to prove that events, alerts and auto blocking fire. That loopback target is only reachable while the in-memory fake is active and `SENTINEL_SCAN_ALLOW_LOOPBACK=1` is set, and only for scan targets; webhooks and quick checks keep refusing private addresses.

Three scenarios cover the detections end to end. The brute force scenario posts six failed logins to a decoy from one address and checks that the BRUTE FORCE flag shows in the live feed and the investigator and that the six attempts produced exactly one detection alert (the four attempts before the threshold still raise one alert each). A parallel scenario posts eight attempts at once from a fresh address and expects every attempt counted and still a single detection alert. The flood scenario sends a burst of requests from one address and checks the flood.detected event, the single alert, the storm report in the live stats, and that the internal flood route refuses a wrong secret.

`npm run shoot` drives a headless browser (puppeteer, dev only) against the production build with seeded data and writes one image per page, per shift and per screen size (360 by 800 up to 1440 by 900) to `tests/visual/out/`, which is git ignored. I look through them after a visual change.

The end-to-end suite sets `SENTINEL_FAKE_FIREBASE=1`, which swaps Firestore and Auth for an in-memory fake. That switch is ignored on Vercel so it can never be turned on in production. The GitHub Actions workflow in `.github/workflows/ci.yml` runs all of the above on every push and pull request.

## Design

The look is called Obsidian Gold: near black panels, warm off white text and one gold accent that is used sparingly, for the active navigation item, the primary button, the live pulse, key numbers and chart lines. It ships in two shifts, and the full token tables are in [`docs/design/obsidian-gold.md`](docs/design/obsidian-gold.md).

* **Night shift** is the default. Anyone who never touched the toggle gets it.
* **Day shift** is the light twin: a warm grey canvas, white cards and a darker gold, with near black text on gold buttons and deeper chip colours so small text keeps its contrast. The choice is remembered in a cookie, so the server renders the right theme on the first byte and nothing flashes.

On tablets and desktops a 64 pixel icon rail on the left holds the navigation grouped by job (Monitor, Defend, Assess, Intelligence and, for admins, Admin), with a tooltip on every icon. A command bar across the top holds the palette trigger, the global threat level, the Night and Day toggle, the bell with the open alert count and the avatar menu. Press Ctrl K anywhere for the command palette to jump to a page, an alert or an address. On phones the rail disappears: a bottom tab bar pins Overview, Alerts, Events and Honeypots and a More sheet lists every other section. The Overview is a bento grid of tiles, and every page was checked on a phone, two iPad sizes and a laptop in both shifts. The Live console stays dark in both shifts, because it is a terminal.

The attack map is MapLibre on OpenFreeMap vector tiles, so it needs no API key and no account. The style sheets (a Day style and a Night style recoloured to the obsidian palette) are JSON files in the repo. Bubbles are coloured by worst severity and sized by event count, and phones narrower than 480 pixels get the top countries list instead of the map.

Every address in the console can carry attacker flags, each one a chip with a text label:

* **BRUTE FORCE**: five failed logins in ten minutes, on a decoy login or the real sign in page.
* **FLOOD**: one address sending more than 120 requests in a minute.
* **SCANNER**: three or more different decoy paths from one address within five minutes.
* **TOR EXIT**: the address is on the Tor exit list, refreshed by the daily cron.
* **REPEAT OFFENDER**: the address has been seen on three or more different days.
* **CLOUD**: the address belongs to a hosting provider (AWS, Azure, Google, DigitalOcean, Hetzner, OVH, Linode, Vultr, M247, Hostinger), which usually means a rented server rather than a person.

The brute force threshold, its window and the auto block rule are edited on the Detections card of the Integrations page (threshold 3 to 50, window 5 to 60 minutes, alert dedupe 1 to 24 hours; the defaults are 5 attempts in 10 minutes with one alert per address per 6 hours). A successful sign in within an hour of a brute force flag escalates its alert to critical. The flood limit lives in the environment as `FLOOD_PER_IP_PER_MIN` (default 120), because the edge middleware cannot read Firestore, so the card shows it read only. A flood raises one alert per address per 30 minutes and puts a Traffic storm banner on the Live console.

Fonts are Sora for headlines, Inter for the interface and JetBrains Mono for addresses, paths and counters, all loaded through `next/font/google`. Tokens live in `src/app/globals.css` as CSS variables and are mapped to Tailwind classes in `tailwind.config.ts`; shared component classes (`surface`, `page-head`, `sev-disc`, `table`) are in `globals.css` too. The Stitch project that holds the reference screens is named Bulletproof Sentinel AI.

## Status

The platform is actively being developed. New detection features, response actions, and integrations are added on a regular basis.

## Contact

For questions, collaboration, or a demo, reach out through GitHub or LinkedIn.

## License

**Proprietary: All Rights Reserved.**

The source code is published for demonstration and portfolio purposes only. It may **not** be copied, forked, redistributed, modified, or used in any product or environment without prior written permission from the author. See the [LICENSE](LICENSE) file for the full terms.

For commercial use, partnerships, or licensing requests, please reach out through GitHub or LinkedIn.
