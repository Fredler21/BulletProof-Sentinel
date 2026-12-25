# Obsidian Gold redesign and attacker flags

Date: 2026-12-25. Status: draft, waiting for Fredler's approval. Nothing in this document is built yet.

## Intent

Bulletproof Sentinel is Fredler's honeypot and deception console (Next.js 15 on Vercel, Firestore, Firebase Auth). It is a working defensive tool and the centrepiece of his portfolio, so it has to look as serious as it behaves. The first redesign (green Canary band) and the second (navy sidebar, indigo accent) both felt generic to him. He picked the Obsidian Gold direction from three Stitch mockups on 2026-12-25.

At the same time the console has to say, at a glance, when one address is hammering a login or flooding the site. Today a quiet auto rule exists (switched off by default) that blocks after 8 failed logins or 3 decoy hits, but even when it is on it never shows a flag. Fredler wants a visible flag after 5 login attempts, and a way to see a flood while it happens.

## Goals

1. Apply the Obsidian Gold visual system to every surface: landing, sign in, dashboard shell, every dashboard page, the Live console and the Day shift twin.
2. Attacker flags computed from behaviour and shown as chips wherever an IP address appears.
3. A BRUTE FORCE flag with an alert, after 5 login attempts from one IP in 10 minutes, on the real sign in and on every decoy login.
4. A FLOOD flag with an alert and a Live console banner when one IP sends more than 120 requests a minute.
5. A command palette (Ctrl K or Cmd K) to jump to pages, IPs and alerts.
6. A Detections section in settings so thresholds are editable without a deploy.
7. A real, zoomable street level map in the Google Analytics Realtime style on the Live console and the Overview, built on MapLibre with free tiles, no API key and no billing.

## Non-goals (this batch)

Batch 2 candidates, waiting for Fredler's picks: IP reputation (AbuseIPDB, GreyNoise), the credentials tried panel, the attacker storyline timeline, a better IP lookup (MaxMind GeoLite2 or ipinfo), decoy health, the daily digest, more canary tokens, country watch. Out of scope for good, as before: multi tenant accounts, true real time push, TLS fingerprinting (not possible on Vercel), Google Maps.

## Anti-goals

- A neon or gamer look. Gold is rationed: active navigation, the primary button, the live pulse, key numbers, chart lines. Never a gold surface.
- Noisy alerts. One alert per IP per flag per window, never one per attempt.
- A Firestore write for every request. Flood detection must not touch Firestore until something is actually detected.
- Any change to the decoy markup or headers. The stealth end to end assertions stay exactly as they are.
- Em dashes or en dashes in any copy.

## Constraints

- Next.js 15 App Router, Firestore through the Admin SDK only, firebase-admin pinned to the 13 line (14 breaks every API route on Vercel).
- Nonce based Content Security Policy on every app page. Fonts therefore load through next/font (self hosted at build time), never from a font CDN.
- Vercel functions are stateless. Edge middleware isolates live per region for a while, but nothing in them is guaranteed to persist.
- Firestore quota matters: the existing cache helpers, read limits and TTL stay in use.
- Tests must stay green: vitest unit suite and the end to end run against `next start` with the fake Firebase (`SENTINEL_FAKE_FIREBASE=1`). New logic gets unit tests with the fake; the e2e run gets one brute force scenario.
- Commits are authored as Fredler21 only, with no co-author trailer. Work happens in a scratch clone, gets pushed, then pulled into `C:\bps-audit\BulletProof-Sentinel`.
- Phones keep the bottom tab bar and the More sheet. Tablets keep an icon rail.
- Role names are super-admin, it-admin, security-analyst, viewer. Settings are for super-admin and it-admin only.

## Approaches considered

### Visual direction

Three directions were mocked up in Stitch (project "Bulletproof Sentinel AI", one design system each):

- Carbon: monochrome graphite, no brand hue, colour only for severity. Safest, least dramatic.
- Obsidian Gold: near black surfaces, one brushed gold accent, icon rail plus command bar, bento grid. Most distinctive. Chosen by Fredler.
- Porcelain Copper: light, warm canvas, copper accent, top tabs. Friendly but the Live console would stay dark, two worlds.

### Where flood counters live

1. Upstash Redis counters. Exact across regions, but needs an account, keys, and under a real flood the command count climbs fast.
2. Firestore per minute buckets. A write per request: the one thing the anti-goals forbid.
3. A sliding 60 second window kept in memory inside the edge middleware, one per isolate, that emits a single detection when a threshold is crossed. Approximate (a flood split across regions counts per region) but costs nothing and adds no write per request.

Chosen: 3. Redis can be added later as an optional exact counter behind an environment variable if the approximation ever proves too loose.

### Where flags live

- Compute flags from recent events every time a list renders. Simple but expensive on every page.
- Store flags on the per IP activity document that already exists for the auto rules (`ip_activity`), updated when an event is recorded, read back in one batched call. Chosen.

## Decisions

### Visual system

Night shift tokens: canvas #0b0b0d, panel #141417, panel hover #1a1a1e, border #232328, strong border #2f2f36, text #f5f4f0, secondary text #a3a39e, muted #6f6f6a, gold #e3b341, gold hover #f0c75e, gold muted fill rgba(227,179,65,0.12), on gold #1a1300. Severity: critical #ff5c7a, high #ff8f4d, medium #f2c14e, low #4fb3ff, healthy #3dd6b8. Medium severity is used only inside chips, never as a surface, so it never competes with the gold accent.

Day shift tokens: canvas #f6f5f2, card #ffffff, border #ebe9e4, strong border #d6d3cd, ink #1c1917, secondary #57534e, muted #a8a29e, gold #b8860b (darker so it passes contrast on white), on gold #ffffff. Severity: critical #dc2626, high #ea580c, medium #ca8a04, low #0284c7, healthy #0f766e.

Night shift becomes the default: no cookie now means dark, a cookie set to light still means Day. Anyone who pressed the toggle to choose Day keeps it; anyone who never touched it wakes up in Night. (My call: the chosen direction is dark first, and the Live console is always dark already.)

Fonts: Sora for headlines, Inter for body, JetBrains Mono for IPs, paths, hashes, timestamps and event types. All three through next/font/google. Tabular numerals on every figure. Headlines stay small (28px page titles, 32px for the one big number on the Overview).

Shape: 12px radius on cards and tiles, 10px on buttons and inputs, 999px on pills and status dots. Cards are flat, 1px border, no drop shadow, with a faint 1px top highlight at 4% white on Night shift. No gradients on buttons.

Shell, desktop and tablet: a 64px icon only rail on the left. Shield mark at the top, then icons grouped by thin dividers in the existing order Monitor, Defend, Assess, Intelligence, Admin (admin groups appear per role as today). Active item: gold icon with a 2px gold bar on the left edge. Tooltips on hover with the label. A 56px command bar across the top: wordmark, the command palette trigger styled as a search field ("Search, jump or ask... Ctrl K"), the global threat level pill (calm, elevated, critical, from the existing live threat helper), the Night and Day toggle, a bell with the open alert count, and the avatar menu with sign out.

Shell, phone: the bottom tab bar and More sheet stay, restyled with the tokens. Active tab in gold.

Overview page: a bento grid of mixed tile sizes, 20px gutters. Threat picture (4 columns, 2 rows): the 24 hour event count in gold, a gold area chart of events per hour, and four compact stats (honeypot hits, unique attackers, brute force flags, flood alerts). Open alerts (4 columns): count, a "n critical" chip, the three newest with severity chip, title, status pill, assignee and time ago. Where attacks come from (4 columns): the real world map described under Attack map, plus the top five countries. Top attackers (8 columns): IP, org and ASN, country, events, flags, last seen, Investigate and Block actions. Decoys (4 columns): the seven traps with status dot, name, path, hits and a seven day sparkline. Live stream (full width): the latest eight events with a gold Live pulse. The credentials tried tile from the mockup is batch 2 and is left out.

Every other dashboard page keeps its layout and takes the tokens, the new page head, cards, tables and chips. A page only gets a layout change if the tokens alone leave it broken.

Live console: stays always dark, takes the Obsidian tokens, and gains the Traffic storm banner described below. The map card still carries no entrance animation.

Landing and sign in: obsidian hero band with a thin gold glow line, gold primary button.

Charts: gold area with a soft fade for single series, severity colours for stacked bars, faint grid in the border colour, monospace axis labels.

### Attack map

Fredler pointed at the Google Analytics Realtime overview as the look he wants: a real street level basemap in a muted style, place names visible, zoomable, with glowing bubbles for live sources and the stats floating over it. The current d3-geo outline map does not feel premium to him and is retired.

Chosen: MapLibre GL (open source, runs in the browser, no key) with free vector tiles from OpenFreeMap. Two style sheets ship with the app: a Day style derived from the Positron look (pale land, light water, grey labels) and a Night style recoloured to the obsidian palette (land #0f0f12, water #141418, roads #232328, muted labels). Style sheets are JSON files in the repo, so the palette is ours, not the tile provider's. Attack sources are a GeoJSON source with three circle layers (halo, body, pulse ring) coloured by worst severity and sized by event count on a square root scale, plus one gold marker for the home node. Hovering a bubble shows IP, city, country, org and flags; clicking it flies the map to that city and opens the investigator link. The map gets a dark glass card floating over its left side with the key numbers, a small legend ("Last 30 minutes · 97 sources") and minimal zoom controls, as in the Stitch variant.

Where it appears: the Live console gets it as a full width band under its header, 300px tall, with the stat tiles floating over it. The Overview "Where attacks come from" tile reuses the same component in a smaller frame. Both are fed by the 80 most active source IPs of the window (the same cap as today), with coordinates from the geo cache first and ipwho.is only for cache misses. Tiles load lazily: the map initialises only when its container is on screen, and never on phones narrower than 480px, which get the top countries list instead.

Content Security Policy: three additions in `buildCsp`: `connect-src https://tiles.openfreemap.org`, `worker-src 'self' blob:`, and `img-src` already allows data and blob. The map card still carries no entrance animation (Chrome paints it blank otherwise).

Not Google Maps: the same look costs an API key tied to the domain, a billing account and a looser CSP, and Google's tiles cannot be recoloured as freely as a MapLibre style sheet. If Fredler ever wants Google's exact tiles anyway, the component boundary stays the same and only the tile layer changes.

The accuracy limit is the IP lookup, not the map. The free ipwho.is lookup is city level at best and often lands on the ISP's registration city. A later upgrade to MaxMind GeoLite2 or ipinfo improves the dots under any map and is batch 2.

### Attacker flags

Flags live on the per IP activity document (`ip_activity/{ipId}`, same id scheme as the auto rules) in a `flags` map:

- `bruteForce`: since, count, lastAt, route
- `flood`: since, peakPerMinute, lastAt, path
- `scanner`: since, lastAt, distinctPaths
- `tor`: checkedAt (true when present)
- `repeat`: daysSeen count
- `cloud`: provider name

Supporting fields on the same document: `daysSeen` (list of dates, capped at 30), `recentPaths` (path and time, last 5 minutes, capped at 20), `loginAttempts` (timestamps inside the brute force window, capped at 50).

Flags are updated right after an event is recorded, by a new step beside the auto rules (not inside them: the auto rules return early when auto block is off, and flags must work regardless). The step runs for `honeypot.*`, `auth.*`, `tripwire.triggered` and `flood.detected` events that carry an IP, with the same guards as the auto rules (never loopback, never a caller reported IP), and skips `system` and `detection.flagged`. It costs one read and one write on the activity document per qualifying event, which is proportionate to the writes those events already make. The auto rules read the same document, so nothing is stored twice. Rules:

- SCANNER: 3 or more different decoy paths from one IP within 5 minutes.
- TOR EXIT: the IP is on the Tor exit list. The list is fetched by the existing daily cron, stored in one Firestore document, and matched when an IP is first seen or every 24 hours.
- REPEAT OFFENDER: seen on 3 or more different days.
- CLOUD: the geo lookup's org or ASN matches a hosting provider list (AWS, Azure, Google, DigitalOcean, Hetzner, OVH, Linode, Vultr, M247, Hostinger). The list is a plain array the builder can extend. Geo data is not on the event hot path (it is looked up on read through the geo cache and ipwho.is), so CLOUD is computed lazily: when the feed, Overview or investigator fetches geo for an IP and the flag is not yet decided, the result is written back to the flags map once. No lookup is added to event recording.
- BRUTE FORCE and FLOOD: below.

Display rules: BRUTE FORCE, FLOOD and SCANNER chips show for 24 hours after their lastAt. TOR EXIT, REPEAT OFFENDER and CLOUD show while present.

Reading: one helper takes a list of IPs, reads their activity documents in one batched call (at most 50 per call, chunked), caches for 15 seconds, and returns flags per IP. Every flag write invalidates the cache entry for that IP, the way event recording already invalidates its prefixes, so a chip appears on the next 3 second poll of the Live feed rather than up to 15 seconds later. The live feed and stats, the Overview, the alerts list, the events table and the investigator all use it. A `FlagChip` component renders a flag with its tint. A chip never appears without its text label.

A new event type `detection.flagged` (metadata: flag, ip, count) is recorded when a flag is first raised, so the Live stream shows "BRUTE FORCE flag raised for 185.220.101.47" as a row.

### Brute force

Counted events: `honeypot.credentials` (every decoy login post: /admin, /wp-login.php, /phpmyadmin and friends, XML-RPC credential calls, the trap and beacon routes) and `auth.login.failure` for the real sign in.

The real sign in needs one addition. Firebase checks passwords in the browser, so a wrong password never reaches the server today; the session route only sees a bad token or a rejected allowlist check. The sign in page therefore gains a small failure beacon: when the Firebase client reports a failed password attempt, the page posts to `/api/auth/failure`, which records `auth.login.failure` (severity medium) with the IP taken from the request headers in the usual trusted way, never from the body. Anyone can call that route, but all they can do is raise the count on their own address, which only flags themselves. The route is rate limited to 30 calls a minute per IP and records nothing else.

Per attempt alerts: today every `honeypot.credentials` event carries severity high, so `recordSecurityEvent` creates an alert and a webhook ping for every single decoy login post. Once an IP's brute force flag is active, further `honeypot.credentials` and `auth.login.failure` events from that IP still record as events but create no alert of their own; the detection alert's title and count are updated instead. The first attempt still raises its own alert, as it does now, because one credential post against a decoy is already worth knowing. The same rule applies to events from an IP with an active flood flag. (My call, after the builder check: six attempts should produce one alert, not six.)

Window: sliding 10 minutes. Threshold: 5 attempts. Both editable in settings.

When the threshold is crossed for the first time in a window: set the flag, record `detection.flagged`, create one alert, severity high, titled "Brute force against /wp-login.php from 185.220.101.47 (5 attempts in 3 min)", source "detection", linked to the triggering event, and send it to the webhook through the existing notify path. The alert is deduplicated per IP: no second brute force alert for that IP for 6 hours; the existing alert's title is updated with the new count instead.

Escalation: when an `auth.login.success` arrives from an IP whose brute force flag is less than one hour old, the open brute force alert for that IP becomes critical, its title becomes "Brute force followed by a successful sign in from 185.220.101.47", and the webhook fires again. This is the chain Huntress and Datadog both treat as the real signal.

The Overview tile "Brute force flags" counts IPs whose brute force lastAt is inside the last 24 hours (one indexed query on `ip_activity`; the composite index ships with the Firestore indexes file).

Auto block: the existing rule keeps its own, higher threshold (8 in 15 minutes) and stays off unless enabled. Settings gain an "Auto block" switch and threshold stored in Firestore; the `AUTO_BLOCK_ENABLED` environment variable remains the fallback when the setting was never saved.

### Flood

Detection runs in the edge middleware, which already sees every request:

- A per isolate map from IP to request timestamps inside a sliding 60 second window. Bounded at 2,000 IPs with least recently used eviction and pruned on every insert, so each request costs constant time.
- The client IP comes from an edge safe copy of the trust rules in `request.ts` (Vercel's forwarded header first, then the last entry of X-Forwarded-For when `TRUST_FORWARDED_FOR` allows it). The IP parsing that currently imports `node:net` moves into a small dependency free module that both the Node code and the middleware import, so there is one copy of the rules.
- Skipped: static assets (`/_next/static`, `/_next/image`, favicon, robots), the internal flood route itself, and the Live console polling routes (`/api/live/feed`, `/api/live/stats`). Nothing is exempted on the strength of a session cookie, because the middleware cannot verify one and an attacker could send a junk cookie to dodge counting. Operators browsing normally never come near 120 requests a minute once the polling routes are excluded.
- Decoy paths and `/api/*` are counted. A flood against a decoy is still a flood.
- Threshold: 120 requests a minute from one IP. Read from the `FLOOD_PER_IP_PER_MIN` environment variable with that default. Middleware cannot read Firestore, so the settings page shows this value as read only with a note that it is set in the environment. (My call: the alternative, fetching a config endpoint from the middleware on every request, costs more than it gives.)
- When crossed, and not already reported for that IP in the last 5 minutes in this isolate, the middleware sends one fire and forget POST to an internal route (`/api/internal/flood`) with the IP, the count and the three most hit paths, authenticated with a shared secret header (a new `INTERNAL_SECRET`, falling back to `CRON_SECRET`). The request is never awaited, so no visitor is slowed down.
- The internal route records a `flood.detected` event (severity high), sets the flood flag with the peak rate and top path, records `detection.flagged`, creates one alert titled "HTTP flood on /admin: 340 req/min from 45.155.205.233" with a Block action, deduplicated per IP for 30 minutes, and notifies the webhook.

Traffic storm banner on the Live console: shown when at least one flood flag is less than 10 minutes old, or when the current minute holds more than 5 times the trailing 60 minute per minute average with at least 30 events in it. The second check uses two Firestore count aggregations (events in the last minute, events in the last hour) added to the stats route, not the capped hour list, because the read cap would truncate exactly during a storm. Count aggregations cost one read per thousand index entries and share the stats route's 5 second cache. The banner names the rate, the top paths and the IPs, and offers Block for each. It is dismissable until the next trigger.

Site wide floods that never touch a recorded event and stay under the per IP line are not detected in this batch. That is stated on the settings page in one sentence.

### Command palette

A client component mounted in the dashboard shell, opened by Ctrl K (Cmd K on Mac) or by clicking the search field in the command bar. Sources: the navigation pages (static), "Investigate 1.2.3.4" and, for admins, "Block 1.2.3.4" when the input parses as an IP (the existing normaliser), and the ten newest alerts fetched once when the palette opens. Keyboard: arrows, Enter, Escape. Fuzzy matching on labels. No eval, nothing that fights the CSP.

### Settings

There is no separate settings page, so the Integrations page (already limited to super-admin and it-admin by `canManageIntegrations`, which is reused as is) gains a Detections card: brute force threshold (3 to 50) and window (5 to 60 minutes), alert dedupe window (1 to 24 hours), auto block switch and threshold, and the read only flood values with their note. Stored at `settings/detections`, cached 60 seconds like the integrations document, editable by super-admin and it-admin only, validated server side the same way the integrations input is.

### Tests

Unit (vitest, fake Firebase): flag rules as pure functions, the brute force window and dedupe, the escalation on success, the flood sliding window with eviction, the Traffic storm condition, palette matching. End to end: the vulnerable site run posts six bad logins to /wp-login.php from one spoofed address (an X-Forwarded-For header, which the server trusts because `TRUST_FORWARDED_FOR` defaults to true and every flag rule ignores loopback) and asserts that the live feed enrichment carries the BRUTE FORCE flag, that exactly one brute force alert exists and that no sixth per attempt alert was created. A second scenario fires 150 requests inside a minute at a decoy path from another spoofed address and asserts a `flood.detected` event and one flood alert; the e2e runner sets `INTERNAL_SECRET` to a fixed test value for the server it boots. The existing stealth assertions on decoy markup stay untouched. Visual: the puppeteer shoot script at 360x800, 768x1024, 1024x1366 and 1440x900 in both shifts, checking for overflow and console errors.

### Delivery order

1. Tokens, fonts and shell (rail, command bar, phone bar), then page by page restyle, Live console last, then the MapLibre map on the Live console and the Overview.
2. Flags storage, reader, chip, scanner, tor, repeat, cloud.
3. Brute force counting, alert, escalation, Overview tile.
4. Flood middleware, internal route, banner.
5. Command palette.
6. Detections settings.
7. Tests, screenshots, Firestore index deploy, README and the design notes in docs.

One feature branch, small commits, pushed as one pull request or several at the builder's discretion.

## Left to the builder

The icon set for the rail, the sparkline implementation, exact wording of alert titles beyond the examples, Firestore index names, how the middleware map is bounded in code, the fuzzy matcher, hosting provider list contents, and the order in which the non Overview pages are restyled.

## Calls made after the builder check

A fresh reviewer read the first draft and asked ten questions. None needed Fredler; each was answered from the code or settled as a call, marked above where it lives:

1. Six decoy login posts no longer produce six alerts: once an IP is flagged, its further attempts update the one detection alert.
2. The real sign in gets a failure beacon from the login page, because Firebase checks passwords in the browser and the server would otherwise never see them.
3. Flag updates run beside the auto rules, not inside them, so they work with auto block off, and only for the event types that matter.
4. CLOUD is computed lazily from geo data already fetched on read; the Overview map is capped at 80 IPs.
5. The middleware gets an edge safe copy of the IP trust rules, exempts only static assets and the polling routes, and trusts no cookie.
6. The e2e tests spoof X-Forwarded-For, cover both brute force and flood, and set a fixed internal secret.
7. The storm check uses count aggregations, not the capped event list.
8. Flag writes invalidate the flags cache per IP.
9. No cookie means Night; an explicit Day choice is kept.
10. The Detections card lives on Integrations behind the existing role check.
