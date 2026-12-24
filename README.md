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

The indexes file also enables the TTL policy on `security_events.expiresAt`, so old events are deleted by Firestore for free.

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

Set `ALERT_WEBHOOK_URL` to a Slack, Discord, Teams or generic JSON webhook and every new alert at or above `ALERT_WEBHOOK_MIN_SEVERITY` (default `high`) is posted there, with a link back to the dashboard when `SENTINEL_PUBLIC_URL` is set.

## Testing

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # unit tests (vitest)
npm run build
npm run test:e2e    # starts the production build with an in-memory Firebase and exercises every flow
```

The end-to-end run also boots a deliberately vulnerable mock site (a fake PHP and WordPress install with a leaked `.env`, open CORS and no security headers) on loopback, registers it as a verified asset, scans it and checks that the scanner reports every weakness. The honeypot and Embed API paths are hit from spoofed addresses to prove that events, alerts and auto blocking fire. That loopback target is only reachable while the in-memory fake is active and `SENTINEL_SCAN_ALLOW_LOOPBACK=1` is set, and only for scan targets; webhooks and quick checks keep refusing private addresses.

The end-to-end suite sets `SENTINEL_FAKE_FIREBASE=1`, which swaps Firestore and Auth for an in-memory fake. That switch is ignored on Vercel so it can never be turned on in production. The GitHub Actions workflow in `.github/workflows/ci.yml` runs all of the above on every push and pull request.

## Design

The console is a navy sidebar on the left and a cool grey canvas on the right. The sidebar carries the logo, the navigation grouped by job (Monitor, Defend, Assess, Intelligence and, for admins, Admin) and the signed in operator. A slim top bar holds the global search, the monitoring dot and the sign out button. Page titles sit plainly on the canvas above white cards. It ships in two shifts:

* **Day shift** is the default: a grey canvas, white cards with one pixel borders and a soft shadow, dark slate text and an indigo accent.
* **Night shift** is one switch away, in the top bar of every page, for long sessions in dim rooms. The canvas turns near black, the cards deep navy, the accent a lighter indigo. The choice is remembered in a cookie, so the server renders the right theme on the first byte and nothing flashes.

On tablets the sidebar collapses to an icon rail. On phones it disappears: a bottom tab bar pins Overview, Alerts, Events and Honeypots and a More sheet lists every other section. Alerts are rows with a round severity disc, honeypots are small tiles with a live status dot, and data tables scroll inside their card on narrow screens. Every page was checked at 360 by 800 (Android phones), 768 by 1024 and 1024 by 1366 (iPads) and 1440 by 900 (laptops) in both shifts.

Both shifts share Inter for the interface, JetBrains Mono for addresses, paths and counters, twelve pixel cards and a five step severity scale (rose, orange, amber, sky, teal). The Live console stays dark in both shifts, because it is a terminal. Tokens live in `src/app/globals.css` as CSS variables and are mapped to Tailwind classes in `tailwind.config.ts`; shared component classes (`surface`, `page-head`, `sev-disc`, `table`) are in `globals.css` too. The Stitch project that holds the reference screens is named Bulletproof Sentinel AI; its design system is the indigo one and it holds the Overview (desktop and phone) and Live console reference screens.

## Status

The platform is actively being developed. New detection features, response actions, and integrations are added on a regular basis.

## Contact

For questions, collaboration, or a demo, reach out through GitHub or LinkedIn.

## License

**Proprietary — All Rights Reserved.**

The source code is published for demonstration and portfolio purposes only. It may **not** be copied, forked, redistributed, modified, or used in any product or environment without prior written permission from the author. See the [LICENSE](LICENSE) file for the full terms.

For commercial use, partnerships, or licensing requests, please reach out through GitHub or LinkedIn.
