# Obsidian Gold redesign and attacker flags: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle Bulletproof Sentinel in the Obsidian Gold system, replace the outline map with a MapLibre street map, and add attacker flags (brute force, flood, scanner, Tor exit, repeat offender, cloud) with alerts, a Live console storm banner, a command palette and an editable Detections card.

**Architecture:** Tokens stay CSS variables mapped to the existing Tailwind names, so most pages restyle by changing values, not class names. Detections hang off `recordSecurityEvent`: a new `applyDetections` step runs before the per event alert and beside the auto rules, stores flags on the existing `ip_activity` document, and a batched cached reader feeds every list. Flood counting lives in the edge middleware with an in memory sliding window and reports through one internal route.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 3, firebase-admin 13 (fake Firestore in tests), vitest, maplibre-gl with OpenFreeMap tiles, next/font/google (Sora, Inter, JetBrains Mono), puppeteer (dev only, screenshots).

**Spec:** `docs/superpowers/specs/2026-12-25-obsidian-gold-redesign-design.md`

## Global Constraints

- firebase-admin stays on the 13 line. Never upgrade it.
- Every app page keeps the nonce based Content Security Policy. Fonts load through next/font/google, never a font CDN. The only CSP additions are `connect-src https://tiles.openfreemap.org` and `worker-src 'self' blob:`.
- No Firestore write per request. Flood detection touches Firestore only when a flood is detected.
- One alert per IP per flag per window. Never one alert per attempt once an IP is flagged.
- Decoy markup and decoy response headers do not change. The existing stealth e2e assertions stay exactly as they are.
- No em dashes or en dashes anywhere in copy, comments or commit messages.
- Commits are authored as Fredler21 only, with no co-author trailer. Work in a scratch clone on branch `feat/obsidian-gold`, push, then pull into `C:\bps-audit\BulletProof-Sentinel`.
- Phones keep the bottom tab bar and the More sheet. Tablets and desktops get the 64px icon rail.
- Role names: super-admin, it-admin, security-analyst, viewer. Settings are for super-admin and it-admin only (`canManageIntegrations`).
- Unit tests run with the fake Firebase (`tests/unit/setup.ts` sets `SENTINEL_FAKE_FIREBASE=1`). The e2e run (`npm run build && npm run test:e2e`) must end with 0 failures.
- Gold is rationed: active navigation, the primary button, the live pulse, key numbers, chart lines. Never a gold surface. Medium severity colour only inside chips.
- Night shift is the default. A cookie set to `light` keeps Day.

## Review Focus

1. A request with no usable client IP (no forwarded header, direct hit) must never be counted, flagged or blocked. Pinned in Task 8 (`ipFromHeaders` returns null) and Task 12 (`applyDetections` returns without reading Firestore when `event.ip` is null or loopback).
2. A beacon event whose IP was reported by the caller (`metadata.ipSource === "reported"`) must never raise a flag against that address. Pinned in Task 12.
3. The Live console polling routes and static assets must never count toward a flood, or an operator watching the console would flag themselves. Pinned in Task 18 (`isFloodExempt`).
4. Hover popups on the map show city, org and IP that come from a third party lookup; they must be inserted as text nodes, never HTML. Pinned in Task 7 (`setDOMContent`, and a unit test on `popupLines`).
5. The Detections settings must reject out of range numbers so a typo cannot silence the brute force rule (threshold 3 to 50, window 5 to 60 minutes, dedupe 1 to 24 hours). Pinned in Task 10.

## File structure

New files:

- `src/lib/ip.ts`: dependency free IP parsing and the proxy trust rules (edge safe).
- `src/lib/flags.ts`: `AttackerFlag`, labels, `activeFlags` (shared by server and client).
- `src/lib/floodWindow.ts`: the sliding window class (edge safe).
- `src/lib/palette.ts`: command palette matching (pure).
- `src/lib/mapTheme.ts`: severity colours per shift, bubble radius, popup content (pure).
- `src/lib/server/ipActivity.ts`: the `ip_activity` document type, load and save, loopback guard.
- `src/lib/server/flagRules.ts`: pure rules for scanner, repeat, login attempts, cloud provider.
- `src/lib/server/detectionSettings.ts`: `settings/detections` storage and validation.
- `src/lib/server/alertStore.ts`: `createAlert`, `patchAlert`.
- `src/lib/server/detections.ts`: `applyDetections`, brute force, escalation, flood recording, flag counts.
- `src/lib/server/flags.ts`: batched cached flag reader, lazy cloud flag.
- `src/lib/server/torExits.ts`: Tor exit list refresh and lookup.
- `src/lib/server/liveSnapshot.ts`: the cached live stats build shared by the stats route and the Overview.
- `src/app/api/auth/failure/route.ts`: sign in failure beacon.
- `src/app/api/internal/flood/route.ts`: flood report receiver.
- `src/app/api/detections/route.ts`: Detections settings API.
- `src/app/dashboard/_components/FlagChip.tsx`, `CommandPalette.tsx`, `CommandBar.tsx`, `AvatarMenu.tsx`, `ThreatPill.tsx`, `AttackMap.tsx`, `TrafficStormBanner.tsx`.
- `src/app/dashboard/integrations/_components/DetectionsForm.tsx`.
- `scripts/build-map-styles.mjs`, `public/map/night.json`, `public/map/day.json`, `scripts/shoot.mjs`.
- `docs/design/obsidian-gold.md`.
- Tests under `tests/unit/`: `ip.test.ts`, `flagRules.test.ts`, `flags.test.ts`, `detectionSettings.test.ts`, `detections.test.ts`, `torExits.test.ts`, `floodWindow.test.ts`, `flood.test.ts`, `storm.test.ts`, `palette.test.ts`, `mapTheme.test.ts`, `fakeFirestore.test.ts`.

Modified: `src/app/globals.css`, `tailwind.config.ts`, `src/app/layout.tsx`, `src/lib/theme.ts`, `src/lib/types.ts`, `src/lib/liveTypes.ts`, `src/lib/server/request.ts`, `src/lib/server/autoRules.ts`, `src/lib/server/events.ts`, `src/lib/server/liveStats.ts`, `src/lib/firebase/fake.ts`, `src/middleware.ts`, `src/app/dashboard/layout.tsx`, `Sidebar.tsx`, `NavLink.tsx`, `src/app/dashboard/page.tsx`, `live/_components/LiveConsole.tsx`, `StatTiles.tsx`, `SourcesPanel.tsx`, `EventStream.tsx`, `api/live/feed/route.ts`, `api/live/stats/route.ts`, `api/cron/scans/route.ts`, `(auth)/login/page.tsx`, `src/lib/authClient.ts`, `alerts/page.tsx`, `events/page.tsx`, `investigate/page.tsx`, `integrations/page.tsx`, `tests/e2e/run.mjs`, `tests/unit/theme.test.ts`, `README.md`, `.env.example`, `.github/workflows/ci.yml`, `package.json`.

Removed: `src/app/dashboard/live/_components/WorldMap.tsx`, the `d3-geo`, `topojson-client`, `world-atlas`, `@types/d3-geo`, `@types/topojson-client`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` packages.

## Setup

- [ ] Clone `https://github.com/Fredler21/BulletProof-Sentinel.git` into a scratch folder, `git checkout -b feat/obsidian-gold`, `npm ci`, confirm `git config user.name` is `Fredler21`.
- [ ] Run `npm run typecheck && npm test` once: expect 130 tests passing before any change.

---

## Part A: visual system

### Task 1: Tokens, fonts and Night by default

**Files:**
- Modify: `src/app/globals.css` (the `:root` and `.dark` blocks only), `tailwind.config.ts`, `src/app/layout.tsx`, `src/lib/theme.ts`, `package.json`
- Test: `tests/unit/theme.test.ts`, `tests/e2e/run.mjs` (the "Security headers and CSP" block)

**Interfaces:**
- Produces: CSS variables with the same names as today plus `--s-gold-muted`; Tailwind classes `font-display`, `font-sans`, `font-mono`; `parseTheme(value): Theme` returning `"dark"` unless the value is exactly `"light"`.

- [ ] **Step 1: Update the theme unit test**

```ts
describe("parseTheme", () => {
  it("defaults to night shift (dark)", () => {
    expect(parseTheme(undefined)).toBe("dark");
    expect(parseTheme(null)).toBe("dark");
    expect(parseTheme("")).toBe("dark");
    expect(parseTheme("purple")).toBe("dark");
    expect(parseTheme("DARK")).toBe("dark");
  });
  it("keeps an explicit day shift choice", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("LIGHT")).toBe("dark");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run tests/unit/theme.test.ts`
Expected: FAIL, `parseTheme(undefined)` returns "light".

- [ ] **Step 3: Flip `parseTheme` in `src/lib/theme.ts`**

`return value === "light" ? "light" : "dark";` and reword the comment: Night shift is the default, Day is remembered.

- [ ] **Step 4: Replace the token values in `globals.css`**

`.dark` (Night) as RGB triplets: bg `11 11 13`, panel `20 20 23`, panel-hover `26 26 30`, border `35 35 40`, border-strong `47 47 54`, accent `227 179 65`, accent-hover `240 199 94`, accent-muted `45 39 28`, on-accent `26 19 0`, band `11 11 13`, band-deep `6 6 8`, on-band `245 244 240`, fg `245 244 240`, body `201 200 194`, muted `163 163 158`, faint `111 111 106`, dim `58 58 66`, sev-critical `255 92 122`, sev-high `255 143 77`, sev-medium `242 193 78`, sev-low `79 179 255`, sev-healthy `61 214 184`.

`:root` (Day): bg `246 245 242`, panel `255 255 255`, panel-hover `250 249 247`, border `235 233 228`, border-strong `214 211 205`, accent `184 134 11`, accent-hover `154 112 10`, accent-muted `246 236 210`, on-accent `255 255 255`, band `11 11 13`, band-deep `6 6 8`, on-band `245 244 240`, fg `28 25 23`, body `68 64 60`, muted `87 83 78`, faint `168 162 158`, dim `231 229 224`, sev-critical `220 38 38`, sev-high `234 88 12`, sev-medium `202 138 4`, sev-low `2 132 199`, sev-healthy `15 118 110`.

Add `--s-gold-muted: rgb(var(--s-accent) / 0.12);` to both blocks. Update the comment at the top: Night is the default, Day is the twin.

- [ ] **Step 5: Fonts through next/font in `src/app/layout.tsx`**

Remove the two `@fontsource-variable` imports. Add `import { Inter, JetBrains_Mono, Sora } from "next/font/google";` with `const sora = Sora({ subsets: ["latin"], variable: "--font-sora", display: "swap" })`, `inter` with `--font-inter`, `jetbrains` (`JetBrains_Mono`) with `--font-jetbrains`. Put the three `.variable` class names on the `html` element next to the `dark` class.

In `tailwind.config.ts` set `fontFamily.sans = ["var(--font-inter)", "Inter", "system-ui", "sans-serif"]`, `fontFamily.display = ["var(--font-sora)", "Sora", "system-ui", "sans-serif"]`, `fontFamily.mono = ["var(--font-jetbrains)", "JetBrains Mono", "ui-monospace", "monospace"]`. Add in `globals.css` inside `@layer components`: `.page-head h1 { @apply font-display; }`.

Run `npm uninstall @fontsource-variable/inter @fontsource-variable/jetbrains-mono`.

- [ ] **Step 6: Update the e2e font and theme assertions**

In `tests/e2e/run.mjs` define `const DARK_RE = /<html[^>]*class="[^"]*\bdark\b/;` near the top. Replace the "app pages ship the Inter and JetBrains Mono webfonts" check with `check("app pages self host Sora, Inter and JetBrains Mono through next/font", css.includes("__Sora") && css.includes("__Inter") && css.includes("__JetBrains_Mono"), cssHref ?? "no stylesheet")`. Replace "day shift (light) is the default: no dark class" with `check("night shift is the default: dark class on <html>", DARK_RE.test(homeHtml))`. Replace "unknown theme cookie falls back to day shift" with the same `DARK_RE` test (an unknown value means Night). Add a request with `cookie: "sentinel-theme=light"` and `check("an explicit day shift cookie keeps day shift", !DARK_RE.test(html))`.

- [ ] **Step 7: Verify**

Run: `npm run typecheck && npx vitest run tests/unit/theme.test.ts && npm run build`
Expected: typecheck clean, 2 tests pass, the build succeeds (next/font downloads the three families at build time).

- [ ] **Step 8: Commit**

```bash
git add src/app/globals.css tailwind.config.ts src/app/layout.tsx src/lib/theme.ts package.json package-lock.json tests/unit/theme.test.ts tests/e2e/run.mjs
git commit -m "style: obsidian gold tokens, self hosted fonts, night shift by default"
```

### Task 2: Surfaces, buttons, bands and the Live canvas

**Files:**
- Modify: `src/app/globals.css` (component layer and the band, hero and live sections), `tailwind.config.ts` (borderRadius, boxShadow)

**Interfaces:**
- Produces: the same class names (`surface`, `btn-primary`, `band`, `hero-glow`, `live-card`, `live-canvas`, `badge-*`, `input`) with Obsidian Gold looks; a new `glass` class for the map overlay card and a `kbd` class for the palette hint.

- [ ] **Step 1: Shape and shadow tokens in `tailwind.config.ts`**

`borderRadius`: DEFAULT `10px`, sm `6px`, md `10px`, lg `12px`, xl `12px`, 2xl `16px`. `boxShadow.card` and `card-hover` become `none`; keep `raised` for sheets and menus.

- [ ] **Step 2: Restyle the component layer in `globals.css`**

`.surface`: `rounded-xl border border-sentinel-border bg-sentinel-panel`, plus `.dark .surface { box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.04); }`. `.surface-hover:hover`: border-strong only. `.btn-primary`: gold background, `text-sentinel-onAccent`, no gradient. `.btn-secondary`, `.btn-ghost`, `.input`: `rounded-md`. `.badge`: `rounded-full`. New `.glass`: `rounded-xl border border-white/10 bg-black/55 backdrop-blur-md text-sentinel-onBand`. New `.kbd`: `rounded border border-sentinel-border bg-sentinel-bg px-1.5 font-mono text-[10px] text-sentinel-faint`.

`.band`: band background, on-band text, `border-bottom: 1px solid rgb(var(--s-accent) / 0.35)`. `.hero-glow`: one radial gold glow top left (`radial-gradient(60rem 28rem at 15% -10%, rgb(var(--s-accent) / 0.18), transparent 60%)`) plus a 1px gold line along the bottom edge (`linear-gradient(to right, transparent, rgb(var(--s-accent) / 0.6), transparent)` sized `100% 1px`, positioned bottom, no repeat).

`.live-canvas`: the same two radial gradients as today at `rgb(var(--s-accent) / 0.08)` and `0.04`. `.live-card`: border, panel at 0.92, no shadow, the same inset highlight as `.surface`.

- [ ] **Step 3: Verify every page still renders**

Run: `npm run build && npm run test:e2e`
Expected: the run ends with `0 failed` (the checks "landing page renders", "login page renders" and "live console page renders" cover the three surfaces).

- [ ] **Step 4: Commit**

```bash
git add src/app/globals.css tailwind.config.ts
git commit -m "style: flat obsidian cards, gold buttons and hero band"
```

### Task 3: The icon rail

**Files:**
- Modify: `src/app/dashboard/_components/Sidebar.tsx`, `src/app/dashboard/_components/NavLink.tsx`

**Interfaces:**
- Consumes: `NavGroup` from `src/app/dashboard/_nav.ts`; `isActivePath` stays exported from `NavLink.tsx` (MobileNav uses it).
- Produces: `Sidebar({ groups, displayName, roleLabel })` with the same signature, 64px wide at every breakpoint from `md` up.

- [ ] **Step 1: Rewrite the sidebar variant of `NavLink`**

The sidebar variant renders a `Link` with `title={label}` and classes `group relative flex h-10 w-10 items-center justify-center rounded-md transition-colors`; active adds `text-sentinel-accent bg-sentinel-accentMuted before:absolute before:-left-3 before:top-2 before:h-6 before:w-0.5 before:rounded-full before:bg-sentinel-accent`; inactive adds `text-sentinel-muted hover:bg-sentinel-panelHover hover:text-sentinel-fg`. A tooltip span: `pointer-events-none absolute left-full top-1/2 z-30 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md border border-sentinel-border bg-sentinel-panel px-2 py-1 text-[12px] text-sentinel-fg opacity-0 shadow-raised transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100`. The label is also present as `sr-only` text inside the link.

- [ ] **Step 2: Rewrite `Sidebar.tsx`**

`aside` classes: `sticky top-0 hidden h-screen w-16 shrink-0 flex-col items-center border-r border-sentinel-border bg-sentinel-bg md:flex`. Shield mark link at the top (`h-14`, gold shield icon inside a `rounded-md bg-sentinel-accentMuted` box). Groups as `ul` lists separated by `hr` elements (`my-2 w-8 border-sentinel-border`), group title as an `sr-only` heading. Bottom: the avatar initial in a 32px circle with `title={displayName + ", " + roleLabel}`. Remove every `lg:` label variant.

- [ ] **Step 3: Verify**

Run: `npm run typecheck && npm run lint`
Expected: clean. In the dev server at 1440 and 768 wide the rail is 64px, the active icon is gold with the left bar, hovering shows the label.

- [ ] **Step 4: Commit**

```bash
git add src/app/dashboard/_components/Sidebar.tsx src/app/dashboard/_components/NavLink.tsx
git commit -m "feat: 64px icon rail with gold active state and tooltips"
```

### Task 4: The command bar

**Files:**
- Create: `src/app/dashboard/_components/CommandBar.tsx`, `ThreatPill.tsx`, `AvatarMenu.tsx`, `src/lib/server/liveSnapshot.ts`
- Modify: `src/app/dashboard/layout.tsx`, `src/app/dashboard/_components/Icon.tsx`, `src/app/api/live/stats/route.ts`

**Interfaces:**
- Consumes: `threatLevel(hourEvents, now): LiveThreat` from `liveStats.ts`; `listRecentAlerts(100)` from `events.ts`; `LogoutButton`, `ThemeToggle`.
- Produces: `eventsSince(since: number, limit: number): Promise<SecurityEvent[]>` and `getThreatSnapshot(): Promise<LiveThreat>` (cached 10 s under `threat:current`, reads events where `createdAt >= now - HOUR_MS`, limit `HOUR_READ_LIMIT`) in `liveSnapshot.ts`; `CommandBar({ displayName, roleLabel, threat, openAlerts, initialDark, searchSlot })` server component, where `searchSlot` is a React node (Task 20 replaces it with the palette trigger; until then it is the restyled search form); `ThreatPill({ threat })`; `AvatarMenu({ displayName, roleLabel })` client component.

- [ ] **Step 1: Create `liveSnapshot.ts` with `eventsSince` and `getThreatSnapshot`**

Move the private `eventsSince` out of `src/app/api/live/stats/route.ts` into this module and import it back in the route.

- [ ] **Step 2: Build `ThreatPill`**

Server component: a `badge` with a dot and the label Calm, Elevated or Critical using the `sev-healthy`, `sev-high`, `sev-critical` tints, `title={threat.reason}`.

- [ ] **Step 3: Build `AvatarMenu`**

Client component. A 32px initial button (`aria-haspopup="menu"`, `aria-expanded`) toggles a `role="menu"` panel (`surface shadow-raised absolute right-0 top-full mt-2 w-56 p-2`) showing `displayName`, `roleLabel` and the `LogoutButton`. Closes on Escape and on a `mousedown` outside the panel.

- [ ] **Step 4: Build `CommandBar` and use it in `layout.tsx`**

Header: `sticky top-0 z-20 h-14 border-b border-sentinel-border bg-sentinel-bg/85 backdrop-blur`. Inside: phone shield link (`md:hidden`), wordmark `Bulletproof Sentinel` (`hidden font-display text-[15px] font-semibold tracking-tight md:block`), `searchSlot` (flex 1, max 36rem), then on the right `ThreatPill` (hidden under `lg`), `ThemeToggle compact`, a bell link to `/dashboard/alerts` with the open count in a gold pill when above zero and an `aria-label` of the form "3 open alerts", and `AvatarMenu`. The search form keeps `action="/dashboard/search"`; its input gets `placeholder="Search, jump or ask..."` and a trailing `kbd` reading `Ctrl K`.

Add `"bell"` to `IconName` and `PATHS` in `Icon.tsx` (bell body and clapper paths).

In `layout.tsx`: `const [threat, alerts] = await Promise.all([getThreatSnapshot().catch(() => null), listRecentAlerts(100).catch(() => [])])`, count open alerts as `(a.status ?? "open") !== "resolved"`, render `CommandBar` in place of the old header.

- [ ] **Step 5: Verify**

Run: `npm run typecheck && npm run lint && npm run build && npm run test:e2e`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add src/app/dashboard/layout.tsx src/app/dashboard/_components src/lib/server/liveSnapshot.ts src/app/api/live/stats/route.ts
git commit -m "feat: command bar with threat pill, alert bell and avatar menu"
```

### Task 5: One live snapshot for the stats route and the Overview bento

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/liveTypes.ts`, `src/lib/server/liveStats.ts`, `src/lib/server/liveSnapshot.ts`, `src/app/api/live/stats/route.ts`, `src/app/api/live/feed/route.ts`, `src/app/dashboard/page.tsx`
- Test: `tests/unit/liveStats.test.ts`

**Interfaces:**
- Produces in `types.ts`: `export type AttackerFlag = "bruteForce" | "flood" | "scanner" | "tor" | "repeat" | "cloud";` and two new members of `SecurityEventType`: `"flood.detected"` and `"detection.flagged"`.
- Produces in `liveTypes.ts`: `LiveSource` gains `org: string | null` and `flags: AttackerFlag[]`; new `MapSource { ip; count; worst: ThreatSeverity; lastSeen; lat; lon; city; country; countryCode; org; flags: AttackerFlag[] }`; new `StormStatus { active: boolean; perMinute: number; hourAverage: number; ips: { ip: string; peakPerMinute: number; path: string | null }[] }`; `LiveStatsPayload` gains `perHour24: number[]`, `topSources24h: LiveSource[]`, `mapSources: MapSource[]`, `bruteForceFlags24h: number`, `floodAlerts24h: number`, `storm: StormStatus`.
- Produces in `liveStats.ts`: `perHourBuckets(events: EventLike[], now: number): number[]` (24 buckets, index 23 is the current hour); `coordsFor(geo: GeoInfo | undefined): { lat: number; lon: number } | null` (moved from the feed route with `COUNTRY_CENTROIDS`); `mapSources(events, geo, flags, limit = 80): MapSource[]`; `stormCondition(input: { lastMinute: number; lastHour: number; newestFloodFlagAt: number | null; now: number }): boolean`; `BuildLiveStatsInput` gains `flags: Map<string, AttackerFlag[]>`, `lastMinuteCount: number`, `hourCount: number`, `floodFlags: { ip: string; peakPerMinute: number; path: string | null; lastAt: number }[]`, `bruteForceFlags24h: number`; `topSources(events, geo, flags, limit)` takes the flags map as its third argument.
- Produces in `liveSnapshot.ts`: `getLiveSnapshot(): Promise<LiveStatsPayload>` (the stats route body, cached 5 s under `live:stats`; until Task 15 and Task 19 fill them, `flags` is an empty Map, `lastMinuteCount`, `hourCount`, `bruteForceFlags24h` are 0 and `floodFlags` is empty).

- [ ] **Step 1: Write the failing tests in `liveStats.test.ts`**

```ts
describe("perHourBuckets", () => {
  it("has 24 buckets with the current hour last", () => {
    const b = perHourBuckets([ev({ createdAt: NOW - 10_000 }), ev({ createdAt: NOW - 23 * 60 * MIN - 5_000 }), ev({ createdAt: NOW - 25 * 60 * MIN })], NOW);
    expect(b).toHaveLength(24);
    expect(b[23]).toBe(1);
    expect(b[0]).toBe(1);
    expect(b.reduce((a, c) => a + c, 0)).toBe(2);
  });
});

describe("mapSources", () => {
  it("returns one bubble per located address, biggest first, capped at the limit", () => {
    const geo = new Map([geo2("198.51.100.1", 40.7, -74), geo2("198.51.100.2", 48.8, 2.3)]);
    const events = [ev({ ip: "198.51.100.1", createdAt: NOW - 1 }), ev({ ip: "198.51.100.1", createdAt: NOW - 2, severity: "critical" }), ev({ ip: "198.51.100.2", createdAt: NOW - 3 }), ev({ ip: "203.0.113.9", createdAt: NOW - 4 })];
    const out = mapSources(events, geo, new Map([["198.51.100.1", ["bruteForce"]]]), 80);
    expect(out.map((s) => s.ip)).toEqual(["198.51.100.1", "198.51.100.2"]);
    expect(out[0]).toMatchObject({ count: 2, worst: "critical", lat: 40.7, lon: -74, flags: ["bruteForce"] });
    expect(mapSources(events, geo, new Map(), 1)).toHaveLength(1);
  });
  it("falls back to the country centroid when the lookup has no coordinates", () => {
    const g: GeoInfo = { ip: "198.51.100.3", country: "Germany", countryCode: "DE", region: null, city: null, org: null, asn: null, lat: null, lon: null, cachedAt: NOW };
    const out = mapSources([ev({ ip: "198.51.100.3", createdAt: NOW - 1 })], new Map([["198.51.100.3", g]]), new Map(), 80);
    expect(out[0]).toMatchObject({ lat: 51, lon: 10 });
  });
});

describe("stormCondition", () => {
  it("is true while a flood flag is under ten minutes old", () => {
    expect(stormCondition({ lastMinute: 0, lastHour: 0, newestFloodFlagAt: NOW - 9 * MIN, now: NOW })).toBe(true);
    expect(stormCondition({ lastMinute: 0, lastHour: 0, newestFloodFlagAt: NOW - 11 * MIN, now: NOW })).toBe(false);
  });
  it("is true when the current minute is five times the hourly average with at least 30 events", () => {
    expect(stormCondition({ lastMinute: 30, lastHour: 300, newestFloodFlagAt: null, now: NOW })).toBe(true);
    expect(stormCondition({ lastMinute: 29, lastHour: 60, newestFloodFlagAt: null, now: NOW })).toBe(false);
    expect(stormCondition({ lastMinute: 50, lastHour: 3000, newestFloodFlagAt: null, now: NOW })).toBe(false);
  });
});
```

`geo2(ip, lat, lon)` is a local helper returning a `[ip, GeoInfo]` tuple with `countryCode: "US"`, `city: "New York"`, `org: "Example"`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/unit/liveStats.test.ts`
Expected: FAIL, `perHourBuckets`, `mapSources` and `stormCondition` are not exported.

- [ ] **Step 3: Implement the helpers and extend `buildLiveStats`**

`stormCondition`: `newestFloodFlagAt !== null && now - newestFloodFlagAt < 10 * MINUTE_MS` or `lastMinute >= 30 && lastMinute > 5 * (lastHour / 60)`. `mapSources`: group by IP like `topSources`, keep only IPs with `coordsFor(geo.get(ip))`, sort by count then lastSeen, slice. `buildLiveStats` fills the new payload fields: `perHour24` from `day`, `topSources24h` from `day` (limit 8), `mapSources` from `day`, `floodAlerts24h` as `day.filter(e => e.type === "flood.detected").length`, `storm` as `{ active: stormCondition(...), perMinute: lastMinuteCount, hourAverage: Math.round(hourCount / 60), ips: floodFlags.slice(0, 5) }` with `newestFloodFlagAt` the max `lastAt` of `floodFlags`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/unit/liveStats.test.ts`
Expected: PASS, every existing test in the file still passes (update the `topSources` calls there with an empty Map third argument).

- [ ] **Step 5: Move the stats body into `getLiveSnapshot` and point both callers at it**

The stats route becomes: session check, `const payload = await getLiveSnapshot()`, return it with `serverTime`. The feed route imports `coordsFor` from `liveStats.ts`.

- [ ] **Step 6: Rebuild the Overview page as the bento**

`src/app/dashboard/page.tsx` loads `getLiveSnapshot()`, `listRecentAlerts(20)`, `listTraps()` and `listRecentEvents(8)` with `Promise.allSettled` as today. Grid: `grid grid-cols-1 gap-5 lg:grid-cols-12`. Tiles, each a `surface` section with `card-head` and `card-body`:

1. Threat picture (`lg:col-span-4 lg:row-span-2`): `eventsLast24h` in `font-display text-[32px] text-sentinel-accent tabular-nums`, an inline SVG gold area chart of `perHour24` (120 by 40 viewBox, same path construction as the `Sparkline` in `StatTiles.tsx`), and four compact stats in a 2 by 2 grid: Honeypot hits (the sum of `hits` over the traps, as the Overview shows today), Unique attackers (`sourcesLast24h`), Brute force flags (`bruteForceFlags24h`), Flood alerts (`floodAlerts24h`).
2. Open alerts (`lg:col-span-4`): open count, a `badge-critical` chip reading "n critical" when above zero, the three newest open alerts (severity badge, title, `StatusPill`, assignee, `TimeAgo`). Link "View all".
3. Where attacks come from (`lg:col-span-4`): placeholder `div` with `id="overview-map"` 220px tall (Task 7 mounts the map here) and the top five countries from `topCountries` as rows with a gold bar.
4. Top attackers (`lg:col-span-8`): table of `topSources24h` with IP (link to the investigator), org, country flag, events, flags (empty cell until Task 16), last seen, and Investigate and Block actions (`BlockIpButton`).
5. Decoys (`lg:col-span-4`): the traps with a status dot (gold when hit in the last 24 h), name, path, hits.
6. Live stream (`lg:col-span-12`): the latest eight events with a gold pulse dot in the card head and a link to the Live console.

Keep the `degraded` notice when any read rejected.

- [ ] **Step 7: Verify**

Run: `npm run typecheck && npm run lint && npm run build && npm run test:e2e`
Expected: green; the e2e "live stats carry the operational counters" check still passes because no field was removed.

- [ ] **Step 8: Commit**

```bash
git add src/lib/types.ts src/lib/liveTypes.ts src/lib/server/liveStats.ts src/lib/server/liveSnapshot.ts src/app/api/live/stats/route.ts src/app/api/live/feed/route.ts src/app/dashboard/page.tsx tests/unit/liveStats.test.ts
git commit -m "feat: shared live snapshot and the overview bento grid"
```

### Task 6: Map style sheets and the Content Security Policy

**Files:**
- Create: `scripts/build-map-styles.mjs`, `public/map/night.json`, `public/map/day.json`
- Modify: `src/middleware.ts` (`buildCsp`), `package.json` (script `map:styles`)
- Test: `tests/e2e/run.mjs` (CSP block)

**Interfaces:**
- Produces: two MapLibre style JSON files served from `/map/night.json` and `/map/day.json`; `buildCsp` gains `https://tiles.openfreemap.org` in `connect-src` and a `worker-src 'self' blob:` directive.

- [ ] **Step 1: Add the e2e CSP assertion**

After the "CSP carries a nonce" check: `check("CSP allows the map tiles and the map worker", csp.includes("https://tiles.openfreemap.org") && csp.includes("worker-src 'self' blob:"), csp.slice(0, 200));`

- [ ] **Step 2: Extend `buildCsp`**

Append `https://tiles.openfreemap.org` to the `connect-src` list and add the directive string `"worker-src 'self' blob:"` after `connect-src`. Nothing else changes.

- [ ] **Step 3: Write `scripts/build-map-styles.mjs`**

Fetches `https://tiles.openfreemap.org/styles/positron`, then writes two files by applying `recolour(style, palette)` and `JSON.stringify(..., null, 0)`:

- `background` layer: `paint["background-color"] = palette.canvas`.
- `fill` layers whose id contains `water`: `fill-color = palette.water`; every other `fill` layer: `fill-color = palette.land`, delete `fill-outline-color`.
- `line` layers whose id contains `boundary`: `line-color = palette.border`, `line-opacity = 0.6`; every other `line` layer: `line-color = palette.road`.
- `symbol` layers whose id starts with `poi`, `road`, `highway`, `airport` or `housenumber`: removed. Remaining `symbol` layers: `text-color = palette.label`, `text-halo-color = palette.land`, `text-halo-width = 1.2`, delete `icon-image` from layout.
- `sources`, `glyphs`, `sprite` and every `filter`, `minzoom`, `maxzoom` stay as they are.

Palettes: night `{ canvas: "#0b0b0d", land: "#0f0f12", water: "#141418", road: "#232328", border: "#2f2f36", label: "#6f6f6a" }`; day `{ canvas: "#f6f5f2", land: "#f6f5f2", water: "#e9e7e2", road: "#e3e1dc", border: "#d6d3cd", label: "#a8a29e" }`.

Add `"map:styles": "node scripts/build-map-styles.mjs"` to `package.json` scripts, run it once, and commit the two generated files (they are a few hundred kilobytes; that is fine).

- [ ] **Step 4: Verify**

Run: `node scripts/build-map-styles.mjs && node -e "const s=require('./public/map/night.json'); if(!s.layers.some(l=>l.type==='symbol')) throw new Error('labels missing'); if(s.layers.some(l=>/^poi/.test(l.id))) throw new Error('poi kept'); console.log(s.layers.length, 'layers')"`
Expected: a layer count is printed, no error. Then `npm run build && npm run test:e2e` is green including the new CSP check.

- [ ] **Step 5: Commit**

```bash
git add scripts/build-map-styles.mjs public/map/night.json public/map/day.json src/middleware.ts package.json tests/e2e/run.mjs
git commit -m "feat: obsidian and day map styles from openfreemap, csp for tiles"
```

### Task 7: The attack map on the Live console and the Overview

**Files:**
- Create: `src/lib/mapTheme.ts`, `src/app/dashboard/_components/AttackMap.tsx`
- Modify: `src/app/dashboard/live/_components/LiveConsole.tsx`, `src/app/dashboard/page.tsx`, `package.json`
- Remove: `src/app/dashboard/live/_components/WorldMap.tsx`, packages `d3-geo`, `topojson-client`, `world-atlas`, `@types/d3-geo`, `@types/topojson-client`
- Test: `tests/unit/mapTheme.test.ts`

**Interfaces:**
- Consumes: `MapSource` from `liveTypes.ts`; `stats.mapSources` from the live stream hook; the two style files from Task 6.
- Produces in `mapTheme.ts` (pure, no DOM): `type Shift = "night" | "day"`; `severityColour(shift: Shift, severity: ThreatSeverity): string` (night: critical `#ff5c7a`, high `#ff8f4d`, medium `#f2c14e`, low `#4fb3ff`; day: `#dc2626`, `#ea580c`, `#ca8a04`, `#0284c7`); `GOLD: Record<Shift, string>` (`#e3b341`, `#b8860b`); `bubbleRadius(count: number): number` = `Math.min(22, 4 + 3 * Math.sqrt(count))`; `HOME = { lat: 38, lon: -97, label: "Sentinel" }`; `popupLines(s: MapSource): string[]` = `[s.ip, [s.city, s.country].filter(Boolean).join(", "), s.org ?? "", flag labels joined by " · "]` with empty strings dropped.
- Produces `AttackMap({ sources, height, legend, overlay, fallback }: { sources: MapSource[]; height: number; legend: string; overlay?: React.ReactNode; fallback?: React.ReactNode })` client component.

- [ ] **Step 1: Write the failing test `tests/unit/mapTheme.test.ts`**

```ts
it("sizes bubbles on a square root scale with a cap", () => {
  expect(bubbleRadius(1)).toBe(7);
  expect(bubbleRadius(16)).toBe(16);
  expect(bubbleRadius(1000)).toBe(22);
});
it("uses the shift's severity colours", () => {
  expect(severityColour("night", "critical")).toBe("#ff5c7a");
  expect(severityColour("day", "low")).toBe("#0284c7");
});
it("builds popup lines as plain text with empty parts dropped", () => {
  const s = { ip: "198.51.100.1", count: 3, worst: "high", lastSeen: 0, lat: 0, lon: 0, city: "<b>x</b>", country: "DE", countryCode: "DE", org: null, flags: ["bruteForce", "tor"] } as MapSource;
  expect(popupLines(s)).toEqual(["198.51.100.1", "<b>x</b>, DE", "BRUTE FORCE · TOR EXIT"]);
});
```

The flag labels come from `FLAG_LABEL` in `src/lib/flags.ts` (Task 9). Until then import a local constant with the same six labels and switch the import in Task 9.

- [ ] **Step 2: Run it to see it fail, implement `mapTheme.ts`, run again**

Run: `npx vitest run tests/unit/mapTheme.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Install maplibre and build `AttackMap.tsx`**

`npm i maplibre-gl` and `npm uninstall d3-geo topojson-client world-atlas @types/d3-geo @types/topojson-client`. Delete `WorldMap.tsx`.

`AttackMap`: `"use client"`, imports `maplibre-gl/dist/maplibre-gl.css`. Renders `<div className="relative overflow-hidden rounded-xl border border-sentinel-border" style={{ height }}>` with the map container, `overlay` absolutely positioned top left (`glass p-4`), zoom buttons bottom left (`+` and `-`, `glass h-7 w-7`), and the `legend` bottom right (`glass px-2 py-1 font-mono text-[11px]`).

Behaviour:
- Lazy: an `IntersectionObserver` on the container; the map is created on first intersection. When `window.innerWidth < 480` the component renders `fallback ?? null` instead of a map and never loads maplibre.
- Shift: read `document.documentElement.classList.contains("dark")` on mount, watch it with a `MutationObserver` on the `class` attribute, and call `map.setStyle(shift === "night" ? "/map/night.json" : "/map/day.json")` on change (re-adding the sources and layers on `style.load`).
- `const maplibregl = (await import("maplibre-gl")).default` inside the effect so the server bundle never sees it. `new maplibregl.Map({ container, style, center: [10, 30], zoom: 1.4, attributionControl: { compact: true } })`.
- Sources: `attacks` (GeoJSON FeatureCollection, one point per `MapSource`, properties `ip`, `colour`, `radius`, `index`) and `home` (one point at `HOME`). Layers: `attack-halo` (circle, `circle-radius: ["*", ["get","radius"], 2.2]`, `circle-color: ["get","colour"]`, opacity 0.18, blur 0.6), `attack-body` (radius from `radius`, colour from `colour`, 1.5px stroke in the canvas colour), `attack-pulse` (a ring layer whose `circle-radius` and `circle-opacity` are updated each animation frame on a 1.8 s cycle; skipped when `prefersReducedMotion()`), `home-dot` (gold, radius 6, 2px stroke) and `home-label` (symbol with text "Sentinel", gold, offset below). `setData` on the `attacks` source whenever `sources` changes.
- Hover on `attack-body`: a `maplibregl.Popup({ closeButton: false, closeOnClick: false })` whose content is built with `document.createElement` from `popupLines(source)` (one `div` per line, first line `font-mono`), set with `setDOMContent`. Never `setHTML`.
- Click on `attack-body`: `map.flyTo({ center: [lon, lat], zoom: 9, duration: 900 })` and `window.location.assign("/dashboard/investigate?ip=" + encodeURIComponent(ip))` after the fly ends (`moveend` once).
- No entrance animation on the container (the Live console keeps its `live-enter` off this card).

- [ ] **Step 4: Mount it on the Live console and the Overview**

`LiveConsole.tsx`: remove the `WorldMap` import and the Show map toggle. Under the header render `AttackMap` at `height={300}` with `legend={"Last hour · " + n + " sources"}` where the sources are `stats.mapSources.filter(s => s.lastSeen >= serverTime - HOUR_MS)`, `overlay` = a glass card with Events (`eventsLastHour`), Honeypot hits, Attackers, Brute force, Flood alerts, and `fallback` = the existing `BreakdownPanel` countries. Keep `StatTiles` below the band on screens under `lg`; on `lg` and up the stat numbers live in the overlay and `StatTiles` is hidden.

`page.tsx` (Overview): replace the `overview-map` placeholder with `AttackMap` at `height={220}`, `legend={"Last 24 hours · " + n + " sources"}`, no overlay, `fallback` = the countries list (which stays visible below the map on wide screens too).

- [ ] **Step 5: Verify**

Run: `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run test:e2e`
Expected: green. In the dev server: Night shows obsidian tiles with grey place names at zoom 1.4, Day shows pale tiles; bubbles appear for located sources; the browser console shows no CSP violation.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mapTheme.ts src/app/dashboard/_components/AttackMap.tsx src/app/dashboard/live/_components/LiveConsole.tsx src/app/dashboard/page.tsx package.json package-lock.json tests/unit/mapTheme.test.ts
git rm src/app/dashboard/live/_components/WorldMap.tsx
git commit -m "feat: maplibre attack map on the live console and the overview"
```

## Part B: attacker flags and brute force

### Task 8: Edge safe IP rules and the shared activity store

**Files:**
- Create: `src/lib/ip.ts`, `src/lib/server/ipActivity.ts`
- Modify: `src/lib/server/request.ts`, `src/lib/server/autoRules.ts`
- Test: `tests/unit/ip.test.ts`, `tests/unit/request.test.ts` (unchanged, must stay green)

**Interfaces:**
- Produces in `ip.ts` (no imports): `isIp(s: string): 0 | 4 | 6`; `normalizeIp(ip: string): string` (IPv4 mapped IPv6 unwrapped); `isLoopback(ip: string): boolean` (`127.*`, `::1`, `::ffff:127.*`, `::`); `sanitizeIpId(ip: string): string` (same rule as `blocklist.ts`); `ipFromHeaders(h: Headers, env: { vercel: boolean; trustForwarded: boolean }): string | null` with today's rules; `envTrust(): { vercel: boolean; trustForwarded: boolean }` reading `process.env.VERCEL` and `TRUST_FORWARDED_FOR`.
- Produces in `ipActivity.ts`: `interface IpFlags { bruteForce?: { since: number; count: number; lastAt: number; route: string | null }; flood?: { since: number; peakPerMinute: number; lastAt: number; path: string | null }; scanner?: { since: number; lastAt: number; distinctPaths: number }; tor?: { checkedAt: number }; repeat?: { daysSeen: number }; cloud?: { provider: string } }`; `interface IpActivityDoc { ip; honeypotCount; honeypotWindowStart; authFailCount; authFailWindowStart; lastUpdated; flags: IpFlags; daysSeen: string[]; recentPaths: { path: string; at: number }[]; loginAttempts: number[]; torCheckedAt: number | null; cloudCheckedAt: number | null; bruteForceAlertId: string | null; bruteForceAlertAt: number | null; floodAlertId: string | null; floodAlertAt: number | null }`; `emptyActivity(ip, now): IpActivityDoc`; `loadActivity(ip): Promise<IpActivityDoc>` (missing fields filled from `emptyActivity`); `saveActivity(doc): Promise<void>`; `ACTIVITY = "ip_activity"`.
- `request.ts` keeps its exports (`normalizeIp`, `ipFromHeaders(h)`, `getRequestIp`, `getRequestUserAgent`) and delegates to `ip.ts` with `envTrust()`.

- [ ] **Step 1: Write the failing test `tests/unit/ip.test.ts`**

```ts
it("classifies addresses without node:net", () => {
  expect(isIp("203.0.113.5")).toBe(4);
  expect(isIp("2001:db8::1")).toBe(6);
  expect(isIp("::ffff:203.0.113.5")).toBe(6);
  expect(isIp("999.1.1.1")).toBe(0);
  expect(isIp("hello")).toBe(0);
});
it("trusts vercel headers only on vercel", () => {
  const h = new Headers({ "x-real-ip": "198.51.100.9", "x-forwarded-for": "203.0.113.5" });
  expect(ipFromHeaders(h, { vercel: true, trustForwarded: true })).toBe("198.51.100.9");
  expect(ipFromHeaders(h, { vercel: false, trustForwarded: true })).toBe("203.0.113.5");
  expect(ipFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.5" }), { vercel: false, trustForwarded: false })).toBeNull();
});
it("knows loopback in every spelling", () => {
  for (const ip of ["127.0.0.1", "127.9.9.9", "::1", "::ffff:127.0.0.1", "::"]) expect(isLoopback(ip)).toBe(true);
  expect(isLoopback("203.0.113.5")).toBe(false);
});
```

- [ ] **Step 2: Run it to see it fail, implement `ip.ts`, make `request.ts` delegate, run both test files**

Run: `npx vitest run tests/unit/ip.test.ts tests/unit/request.test.ts`
Expected: PASS for all. `isIp` uses two regular expressions: dotted quad with each octet 0 to 255, and an IPv6 check that splits on `::` at most once, allows 1 to 8 groups of 1 to 4 hex digits and an optional trailing dotted quad.

- [ ] **Step 3: Create `ipActivity.ts` and make `autoRules.ts` use it**

Move `loadActivity`, `saveActivity`, `isLoopback` and `sanitizeIpId` out of `autoRules.ts`; `applyAutoRules(event, preloaded?: IpActivityDoc)` uses the preloaded document when given and otherwise loads it.

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npx vitest run`
Expected: green.

```bash
git add src/lib/ip.ts src/lib/server/ipActivity.ts src/lib/server/request.ts src/lib/server/autoRules.ts tests/unit/ip.test.ts
git commit -m "refactor: edge safe ip rules and a shared ip activity store"
```

### Task 9: Flag types, labels and the pure rules

**Files:**
- Create: `src/lib/flags.ts`, `src/lib/server/flagRules.ts`
- Modify: `src/lib/mapTheme.ts` (import `FLAG_LABEL` from `src/lib/flags.ts`)
- Test: `tests/unit/flagRules.test.ts`

**Interfaces:**
- Produces in `flags.ts`: `FLAG_ORDER: AttackerFlag[]` = bruteForce, flood, scanner, tor, repeat, cloud; `FLAG_LABEL: Record<AttackerFlag, string>` = `BRUTE FORCE`, `FLOOD`, `SCANNER`, `TOR EXIT`, `REPEAT OFFENDER`, `CLOUD`; `FLAG_TINT: Record<AttackerFlag, string>` (badge classes: `badge-critical`, `badge-high`, `badge-medium`, `badge-accent`, `badge-low`, `badge-muted`); `activeFlags(flags: IpFlags | undefined, now: number): AttackerFlag[]` (bruteForce, flood and scanner only while `now - lastAt < 24 h`; tor, repeat and cloud while present; in `FLAG_ORDER`).
- Produces in `flagRules.ts`: `DAY_MS`, `SCANNER_WINDOW_MS = 5 * 60_000`, `SCANNER_MIN_PATHS = 3`, `REPEAT_MIN_DAYS = 3`; `pushRecentPath(paths, path, now): { path; at }[]` (drops entries older than 5 min, caps at 20); `distinctRecentPaths(paths, now): number`; `pushDay(days: string[], now): string[]` (UTC `YYYY-MM-DD`, no duplicates, cap 30); `pushLoginAttempt(attempts: number[], now, windowMs): number[]` (drops attempts outside the window, cap 50); `CLOUD_PROVIDERS: { match: RegExp; name: string }[]` for AWS (`amazon|aws`), Azure (`microsoft|azure`), Google (`google`), DigitalOcean, Hetzner, OVH, Linode (`linode|akamai`), Vultr (`vultr|choopa`), M247, Hostinger; `cloudProvider(org: string | null, asn: string | null): string | null`.

- [ ] **Step 1: Write the failing tests**

```ts
it("counts distinct decoy paths inside five minutes", () => {
  let p: { path: string; at: number }[] = [];
  p = pushRecentPath(p, "/.env", NOW - 4 * MIN);
  p = pushRecentPath(p, "/.git/HEAD", NOW - 3 * MIN);
  p = pushRecentPath(p, "/.env", NOW - 1 * MIN);
  expect(distinctRecentPaths(p, NOW)).toBe(2);
  expect(distinctRecentPaths(pushRecentPath(p, "/wp-config.php", NOW), NOW)).toBe(3);
  expect(distinctRecentPaths(p, NOW + 6 * MIN)).toBe(0);
});
it("caps recent paths at twenty and login attempts at fifty", () => {
  let p: { path: string; at: number }[] = [];
  for (let i = 0; i < 30; i += 1) p = pushRecentPath(p, "/p" + i, NOW);
  expect(p).toHaveLength(20);
  let a: number[] = [];
  for (let i = 0; i < 60; i += 1) a = pushLoginAttempt(a, NOW + i, 10 * MIN);
  expect(a).toHaveLength(50);
  expect(pushLoginAttempt([NOW - 11 * MIN, NOW - 9 * MIN], NOW, 10 * MIN)).toEqual([NOW - 9 * MIN, NOW]);
});
it("records distinct UTC days", () => {
  const d1 = pushDay([], Date.UTC(2026, 11, 25, 23, 59));
  const d2 = pushDay(d1, Date.UTC(2026, 11, 26, 0, 1));
  expect(d2).toEqual(["2026-12-25", "2026-12-26"]);
  expect(pushDay(d2, Date.UTC(2026, 11, 26, 12))).toHaveLength(2);
});
it("names hosting providers from org or asn text", () => {
  expect(cloudProvider("Amazon Technologies Inc.", "AS16509")).toBe("AWS");
  expect(cloudProvider("Hetzner Online GmbH", null)).toBe("Hetzner");
  expect(cloudProvider("Deutsche Telekom AG", "AS3320")).toBeNull();
  expect(cloudProvider(null, null)).toBeNull();
});
it("shows time boxed flags for a day and the others while present", () => {
  const flags = { bruteForce: { since: NOW - 25 * 60 * MIN, count: 5, lastAt: NOW - 25 * 60 * MIN, route: "/wp-login.php" }, scanner: { since: NOW, lastAt: NOW - 60 * MIN, distinctPaths: 3 }, tor: { checkedAt: NOW - 40 * DAY_MS }, cloud: { provider: "AWS" } };
  expect(activeFlags(flags, NOW)).toEqual(["scanner", "tor", "cloud"]);
  expect(activeFlags(undefined, NOW)).toEqual([]);
});
```

- [ ] **Step 2: Run to see them fail, implement both modules, run again**

Run: `npx vitest run tests/unit/flagRules.test.ts tests/unit/mapTheme.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Commit**

```bash
git add src/lib/flags.ts src/lib/server/flagRules.ts src/lib/mapTheme.ts tests/unit/flagRules.test.ts
git commit -m "feat: attacker flag labels and the pure scanner, repeat and cloud rules"
```

### Task 10: Detection settings storage

**Files:**
- Create: `src/lib/server/detectionSettings.ts`
- Modify: `src/lib/types.ts`, `src/lib/server/autoRules.ts`, `src/lib/server/integrations.ts` (`environmentStatus` auto block row reads the setting)
- Test: `tests/unit/detectionSettings.test.ts`

**Interfaces:**
- Produces in `types.ts`: `interface DetectionSettings { bruteForceThreshold: number; bruteForceWindowMin: number; alertDedupeHours: number; autoBlockEnabled: boolean | null; autoBlockThreshold: number; updatedAt: number; updatedBy: string | null }`.
- Produces in `detectionSettings.ts`: `DEFAULT_DETECTION_SETTINGS` = `{ bruteForceThreshold: 5, bruteForceWindowMin: 10, alertDedupeHours: 6, autoBlockEnabled: null, autoBlockThreshold: 8, updatedAt: 0, updatedBy: null }`; `LIMITS` = threshold 3 to 50, window 5 to 60, dedupe 1 to 24, auto block threshold 3 to 50; `parseDetectionInput(body: unknown): ParseResult<DetectionInput>` (integers only, each out of range value rejected with a sentence naming the field and its range; `autoBlockEnabled` accepts `true`, `false` or `null`); `getDetectionSettings(): Promise<DetectionSettings>` cached 60 s under `settings:detections`; `saveDetectionSettings(input, updatedBy): Promise<DetectionSettings>` (invalidates the cache); `isAutoBlockEnabled(s: DetectionSettings): boolean` = `s.autoBlockEnabled ?? (process.env.AUTO_BLOCK_ENABLED ?? "").toLowerCase() === "true"`; `floodPerMinute(): number` = `FLOOD_PER_IP_PER_MIN` parsed, default 120.

- [ ] **Step 1: Write the failing tests**

```ts
it("accepts the defaults and whole numbers inside the limits", () => {
  const r = parseDetectionInput({ bruteForceThreshold: 7, bruteForceWindowMin: 15, alertDedupeHours: 2, autoBlockEnabled: true, autoBlockThreshold: 10 });
  expect(r).toEqual({ ok: true, value: { bruteForceThreshold: 7, bruteForceWindowMin: 15, alertDedupeHours: 2, autoBlockEnabled: true, autoBlockThreshold: 10 } });
});
it("rejects values outside the ranges", () => {
  expect(parseDetectionInput({ bruteForceThreshold: 2 }).ok).toBe(false);
  expect(parseDetectionInput({ bruteForceThreshold: 51 }).ok).toBe(false);
  expect(parseDetectionInput({ bruteForceWindowMin: 4 }).ok).toBe(false);
  expect(parseDetectionInput({ alertDedupeHours: 25 }).ok).toBe(false);
  expect(parseDetectionInput({ bruteForceThreshold: 5.5 }).ok).toBe(false);
  expect(parseDetectionInput({ autoBlockEnabled: "yes" }).ok).toBe(false);
});
it("saves, reads back and falls back to the environment for auto block", async () => {
  expect(await getDetectionSettings()).toEqual(DEFAULT_DETECTION_SETTINGS);
  const saved = await saveDetectionSettings({ ...DEFAULT_DETECTION_SETTINGS, bruteForceThreshold: 3, autoBlockEnabled: null }, "u1");
  expect((await getDetectionSettings()).bruteForceThreshold).toBe(3);
  process.env.AUTO_BLOCK_ENABLED = "true";
  expect(isAutoBlockEnabled(saved)).toBe(true);
  expect(isAutoBlockEnabled({ ...saved, autoBlockEnabled: false })).toBe(false);
  expect(floodPerMinute()).toBe(120);
});
```

Use `beforeEach(() => { resetFakeFirebase(); clearCache(); })` and restore `process.env` as `integrations.test.ts` does.

- [ ] **Step 2: Run to see them fail, implement, run again**

Run: `npx vitest run tests/unit/detectionSettings.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Wire auto block into `autoRules.ts` and `environmentStatus`**

`applyAutoRules` awaits `getDetectionSettings()`, returns early when `!isAutoBlockEnabled(settings)`, and uses `settings.autoBlockThreshold` in place of `AUTH_FAIL_THRESHOLD`. `environmentStatus` keeps the env based row but its `detail` says "Saved setting wins over AUTO_BLOCK_ENABLED when set".

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npx vitest run`
Expected: green.

```bash
git add src/lib/types.ts src/lib/server/detectionSettings.ts src/lib/server/autoRules.ts src/lib/server/integrations.ts tests/unit/detectionSettings.test.ts
git commit -m "feat: detection settings document with validated thresholds"
```

### Task 11: Alert store and the fake Firestore additions

**Files:**
- Create: `src/lib/server/alertStore.ts`
- Modify: `src/lib/server/events.ts`, `src/lib/types.ts` (`AlertItem.ip?: string | null`), `src/lib/firebase/fake.ts`
- Test: `tests/unit/fakeFirestore.test.ts`

**Interfaces:**
- Produces in `alertStore.ts`: `createAlert(input: Omit<AlertItem, "id">): Promise<AlertItem>` (new doc id, `invalidatePrefix("alerts:")`); `patchAlert(id: string, patch: Partial<Pick<AlertItem, "title" | "severity" | "status">>): Promise<AlertItem | null>` (update then read back, invalidates the prefix).
- `events.ts`: `createAlertFromEvent` delegates to `createAlert` and sets `ip: event.ip`.
- `fake.ts`: `fakeDb.getAll(...refs: DocRef[]): Promise<Snap[]>` and `Query.count(): { get(): Promise<{ data(): { count: number } }> }`.

- [ ] **Step 1: Write the failing test `tests/unit/fakeFirestore.test.ts`**

```ts
it("getAll returns one snapshot per ref in order, missing docs included", async () => {
  await fakeDb.collection("t").doc("a").set({ n: 1 });
  const snaps = await fakeDb.getAll(fakeDb.collection("t").doc("a"), fakeDb.collection("t").doc("b"));
  expect(snaps.map((s) => s.exists)).toEqual([true, false]);
  expect(snaps[0].data()).toEqual({ n: 1 });
});
it("count aggregates a filtered query", async () => {
  for (let i = 0; i < 5; i += 1) await fakeDb.collection("t").doc("d" + i).set({ at: i });
  const agg = await fakeDb.collection("t").where("at", ">=", 2).count().get();
  expect(agg.data().count).toBe(3);
});
```

- [ ] **Step 2: Run to see it fail, implement both fake methods, run again**

Run: `npx vitest run tests/unit/fakeFirestore.test.ts`
Expected: FAIL then PASS. The real Admin SDK has the same `getAll` and `count()` shapes, so no adapter is needed in production code.

- [ ] **Step 3: Create `alertStore.ts`, delegate from `events.ts`, add `ip` to `AlertItem`**

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npx vitest run`
Expected: green.

```bash
git add src/lib/server/alertStore.ts src/lib/server/events.ts src/lib/types.ts src/lib/firebase/fake.ts tests/unit/fakeFirestore.test.ts
git commit -m "refactor: alert store helpers, alerts carry the source ip, fake getAll and count"
```

### Task 12: `applyDetections`: scanner, repeat and the brute force flag

**Files:**
- Create: `src/lib/server/detections.ts`
- Modify: `src/lib/server/events.ts` (`recordSecurityEvent` order)
- Test: `tests/unit/detections.test.ts`

**Interfaces:**
- Consumes: `loadActivity`, `saveActivity`, `IpActivityDoc` (Task 8); rules from `flagRules.ts` (Task 9); `getDetectionSettings` (Task 10); `createAlert`, `patchAlert` (Task 11); `notifyAlert` from `notify.ts`; `invalidate` from `cache.ts`.
- Produces: `interface DetectionOutcome { activity: IpActivityDoc | null; suppressEventAlert: boolean; raised: AttackerFlag[] }`; `applyDetections(event: SecurityEvent, now = Date.now()): Promise<DetectionOutcome>`; `isCountedForDetections(event): boolean` (type starts with `honeypot.` or `auth.`, or is `tripwire.triggered` or `flood.detected`; has an IP; IP not loopback; `metadata.ipSource !== "reported"`); `bruteForceTitle(route: string | null, ip: string, count: number, windowStartedAt: number, now: number): string` = `Brute force against ${route ?? "the sign in"} from ${ip} (${count} attempts in ${m} min)` with `m = Math.max(1, Math.ceil((now - windowStartedAt) / 60_000))`; `countBruteForceFlags(sinceMs: number): Promise<number>` (count query on `ip_activity` where `flags.bruteForce.lastAt >= sinceMs`); `DETECTION_SOURCE = "detection"`.
- `recordSecurityEvent` new order: write the event; `const outcome = await applyDetections(event)` (errors swallowed like the auto rules, outcome defaults to no suppression); create the per event alert for high or critical only when `!outcome.suppressEventAlert`; `applyAutoRules(event, outcome.activity ?? undefined)`.

Rules inside `applyDetections`, in this order, on the loaded document:
1. `daysSeen = pushDay(...)`; `flags.repeat = { daysSeen: n }` when `n >= REPEAT_MIN_DAYS`.
2. For `honeypot.*` events: `recentPaths = pushRecentPath(..., event.route ?? "/")`; when `distinctRecentPaths >= SCANNER_MIN_PATHS`: set `flags.scanner` (`since` kept when already set, `lastAt = now`, `distinctPaths`).
3. For `honeypot.credentials` and `auth.login.failure`: `loginAttempts = pushLoginAttempt(..., windowMs)`; when `count >= threshold`: if there is no `bruteForceAlertId` inside the dedupe window, set `flags.bruteForce = { since: now, count, lastAt: now, route: event.route }`, create the alert (`severity: "high"`, `source: DETECTION_SOURCE`, `eventId: event.id`, `ip`, `status: "open"`, `acknowledged: false`, `assigneeUid: null`, `assigneeName: null`, `notesCount: 0`), store `bruteForceAlertId` and `bruteForceAlertAt = now`, call `notifyAlert`, push `"bruteForce"` to `raised`; otherwise update `count` and `lastAt` and `patchAlert(bruteForceAlertId, { title })`.
4. `suppressEventAlert` is true when `bruteForceAlertAt` is inside the dedupe window or `floodAlertAt` is inside the last 30 minutes (Task 18 sets those).
5. Save the document, `invalidate("flags:" + ip)`, and for every flag in `raised` record a `detection.flagged` event (`severity: "medium"`, `message: FLAG_LABEL[flag] + " flag raised for " + ip`, `metadata: { flag, ip, count }`) through `recordSecurityEvent`. That event type is skipped by `isCountedForDetections`, so it does not recurse.

Any `detection.flagged` and `system` events return `{ activity: null, suppressEventAlert: false, raised: [] }` before any read.

- [ ] **Step 1: Write the failing tests**

```ts
const IP = "203.0.113.77";
function cred(createdAt: number, ip = IP): SecurityEvent { /* type honeypot.credentials, severity high, route "/wp-login.php" */ }

it("does nothing for loopback, missing or caller reported addresses", async () => {
  for (const e of [cred(NOW, "127.0.0.1"), { ...cred(NOW), ip: null }, { ...cred(NOW), metadata: { ipSource: "reported" } }]) {
    expect(await applyDetections(e, NOW)).toEqual({ activity: null, suppressEventAlert: false, raised: [] });
  }
  expect(dumpStore().ip_activity ?? 0).toBe(0);
});
it("raises the brute force flag on the fifth attempt in ten minutes and alerts once", async () => {
  for (let i = 0; i < 4; i += 1) expect((await applyDetections(cred(NOW + i * 1000), NOW + i * 1000)).raised).toEqual([]);
  const fifth = await applyDetections(cred(NOW + 4000), NOW + 4000);
  expect(fifth.raised).toEqual(["bruteForce"]);
  expect(fifth.suppressEventAlert).toBe(true);
  expect(fifth.activity?.flags.bruteForce).toMatchObject({ count: 5, route: "/wp-login.php" });
  const sixth = await applyDetections(cred(NOW + 5000), NOW + 5000);
  expect(sixth.raised).toEqual([]);
  const alerts = await listRecentAlerts(50);
  const brute = alerts.filter((a) => a.source === "detection");
  expect(brute).toHaveLength(1);
  expect(brute[0].title).toBe("Brute force against /wp-login.php from 203.0.113.77 (6 attempts in 1 min)");
  expect(brute[0].severity).toBe("high");
});
it("forgets attempts outside the window", async () => {
  for (let i = 0; i < 4; i += 1) await applyDetections(cred(NOW + i), NOW + i);
  expect((await applyDetections(cred(NOW + 11 * MIN), NOW + 11 * MIN)).raised).toEqual([]);
});
it("flags a scanner after three decoy paths in five minutes and a repeat offender after three days", async () => {
  const hit = (route: string, at: number) => ({ ...cred(at), type: "honeypot.trigger" as const, severity: "medium" as const, route });
  await applyDetections(hit("/.env", NOW), NOW);
  await applyDetections(hit("/.git/HEAD", NOW + 1), NOW + 1);
  const third = await applyDetections(hit("/wp-config.php", NOW + 2), NOW + 2);
  expect(third.raised).toEqual(["scanner"]);
  await applyDetections(hit("/.env", NOW + DAY_MS), NOW + DAY_MS);
  const day3 = await applyDetections(hit("/.env", NOW + 2 * DAY_MS), NOW + 2 * DAY_MS);
  expect(day3.activity?.flags.repeat).toEqual({ daysSeen: 3 });
});
it("records one detection.flagged event per raised flag", async () => {
  for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
  const flagged = (await listRecentEvents(50)).filter((e) => e.type === "detection.flagged");
  expect(flagged).toHaveLength(1);
  expect(flagged[0].message).toBe("BRUTE FORCE flag raised for 203.0.113.77");
});
it("suppresses per attempt alerts once flagged, through recordSecurityEvent", async () => {
  for (let i = 0; i < 6; i += 1) await recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "try", ip: IP, route: "/wp-login.php" });
  const alerts = await listRecentAlerts(50);
  expect(alerts.filter((a) => a.source === "honeypot.credentials")).toHaveLength(4);
  expect(alerts.filter((a) => a.source === "detection")).toHaveLength(1);
});
```

Clear the fake store and cache in `beforeEach`, and stub `fetch` with `vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))` so geo lookups fail at once.

- [ ] **Step 2: Run to see them fail, implement `detections.ts`, rewire `recordSecurityEvent`, run again**

Run: `npx vitest run tests/unit/detections.test.ts`
Expected: FAIL then PASS. Then `npx vitest run` for the whole suite: `honeypotResponses`, `xmlrpc` and `uploadTrap` tests still pass because they never cross the threshold.

- [ ] **Step 3: Commit**

```bash
git add src/lib/server/detections.ts src/lib/server/events.ts tests/unit/detections.test.ts
git commit -m "feat: attacker flags with a brute force alert after five attempts in ten minutes"
```

### Task 13: Escalation on a successful sign in and the sign in failure beacon

**Files:**
- Create: `src/app/api/auth/failure/route.ts`
- Modify: `src/lib/server/detections.ts`, `src/lib/authClient.ts`, `src/app/(auth)/login/page.tsx`
- Test: `tests/unit/detections.test.ts`

**Interfaces:**
- Produces in `detections.ts`: the `auth.login.success` branch of `applyDetections`: when `flags.bruteForce` exists, `now - flags.bruteForce.since < 60 * 60_000` and `bruteForceAlertId` is set, `patchAlert(id, { severity: "critical", title: "Brute force followed by a successful sign in from " + ip })` and `notifyAlert` again.
- Produces the route `POST /api/auth/failure`: `runtime = "nodejs"`; IP from `getRequestIp` only; `checkRateLimit("auth:failure", ip ?? "unknown", 30, 60_000)` returning 429 with `Retry-After` when exhausted; ignores the body entirely; records `auth.login.failure` with `severity: "medium"`, `message: "Sign in failed from the operator sign in page"`, `route: "/login"`; answers `{ ok: true }` (202) and `{ ok: false }` (400) when no IP is known.
- Produces in `authClient.ts`: `reportSignInFailure(): Promise<void>` (POST with an empty JSON body, errors swallowed); `isPasswordFailure(err: unknown): boolean` true for codes `auth/invalid-credential`, `auth/wrong-password`, `auth/user-not-found`, `auth/too-many-requests`.
- Login page: in the `catch` of `onSubmit`, `if (isPasswordFailure(err)) void reportSignInFailure();` before setting the error text.

- [ ] **Step 1: Write the failing tests**

```ts
it("escalates the brute force alert to critical when a sign in succeeds within the hour", async () => {
  for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
  await applyDetections({ ...cred(NOW + 30 * MIN), type: "auth.login.success", severity: "low", route: "/api/auth/session" }, NOW + 30 * MIN);
  const alert = (await listRecentAlerts(50)).find((a) => a.source === "detection");
  expect(alert).toMatchObject({ severity: "critical", title: "Brute force followed by a successful sign in from 203.0.113.77" });
});
it("does not escalate after the hour has passed", async () => {
  for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
  await applyDetections({ ...cred(NOW + 61 * MIN), type: "auth.login.success", severity: "low" }, NOW + 61 * MIN);
  expect((await listRecentAlerts(50)).find((a) => a.source === "detection")?.severity).toBe("high");
});
it("counts real sign in failures toward the same window as decoy posts", async () => {
  for (let i = 0; i < 3; i += 1) await applyDetections(cred(NOW + i), NOW + i);
  await applyDetections({ ...cred(NOW + 3), type: "auth.login.failure", severity: "medium", route: "/login" }, NOW + 3);
  const fifth = await applyDetections({ ...cred(NOW + 4), type: "auth.login.failure", severity: "medium", route: "/login" }, NOW + 4);
  expect(fifth.raised).toEqual(["bruteForce"]);
});
```

- [ ] **Step 2: Run to see them fail, implement the branch, run again**

Run: `npx vitest run tests/unit/detections.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Add the beacon route and the login page call**

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npm run lint && npx vitest run`
Expected: green.

```bash
git add src/lib/server/detections.ts src/app/api/auth/failure/route.ts src/lib/authClient.ts "src/app/(auth)/login/page.tsx" tests/unit/detections.test.ts
git commit -m "feat: sign in failures count toward brute force and a success escalates the alert"
```

### Task 14: Tor exit list

**Files:**
- Create: `src/lib/server/torExits.ts`
- Modify: `src/lib/server/detections.ts`, `src/app/api/cron/scans/route.ts`
- Test: `tests/unit/torExits.test.ts`

**Interfaces:**
- Produces: `TOR_EXIT_URL = "https://check.torproject.org/torbulkexitlist"`; `refreshTorExitList(fetchImpl = fetch): Promise<number>` (fetches the plain text list, keeps lines that pass `isIp`, writes `settings/tor_exits` as `{ ips: string[], fetchedAt: number }`, invalidates `settings:tor_exits`, returns the count; on any error returns the stored count unchanged); `isTorExit(ip: string): Promise<boolean>` (reads the document cached 60 min as a `Set`); the cron route calls `refreshTorExitList()` after the scans and reports `torExits: n` in its JSON.
- In `applyDetections`: when `torCheckedAt` is null or older than 24 h, `flags.tor = { checkedAt: now }` if `await isTorExit(ip)` else delete `flags.tor`; set `torCheckedAt = now`; push `"tor"` to `raised` when newly set.

- [ ] **Step 1: Write the failing tests**

```ts
it("stores only valid addresses from the bulk list and answers lookups from it", async () => {
  const fetchImpl = (async () => new Response("185.220.101.47\n# comment\nnot-an-ip\n2001:db8::7\n")) as typeof fetch;
  expect(await refreshTorExitList(fetchImpl)).toBe(2);
  expect(await isTorExit("185.220.101.47")).toBe(true);
  expect(await isTorExit("2001:db8::7")).toBe(true);
  expect(await isTorExit("203.0.113.5")).toBe(false);
});
it("keeps the old list when the fetch fails", async () => {
  await refreshTorExitList((async () => new Response("185.220.101.47\n")) as typeof fetch);
  expect(await refreshTorExitList((async () => { throw new Error("down"); }) as typeof fetch)).toBe(1);
  expect(await isTorExit("185.220.101.47")).toBe(true);
});
it("flags a tor exit once and rechecks only after a day", async () => {
  await refreshTorExitList((async () => new Response("203.0.113.77\n")) as typeof fetch);
  const first = await applyDetections(cred(NOW), NOW);
  expect(first.raised).toEqual(["tor"]);
  expect(first.activity?.torCheckedAt).toBe(NOW);
  const second = await applyDetections(cred(NOW + 1), NOW + 1);
  expect(second.raised).toEqual([]);
});
```

- [ ] **Step 2: Run to see them fail, implement, run again**

Run: `npx vitest run tests/unit/torExits.test.ts tests/unit/detections.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Commit**

```bash
git add src/lib/server/torExits.ts src/lib/server/detections.ts src/app/api/cron/scans/route.ts tests/unit/torExits.test.ts
git commit -m "feat: tor exit flag from the daily refreshed bulk exit list"
```

### Task 15: Flag reader, the chip, and flags in the live feed and stats

**Files:**
- Create: `src/lib/server/flags.ts`, `src/app/dashboard/_components/FlagChip.tsx`
- Modify: `src/lib/liveTypes.ts` (`LiveFeedItem.flags: AttackerFlag[]`), `src/app/api/live/feed/route.ts`, `src/lib/server/liveSnapshot.ts`, `src/app/dashboard/live/_components/EventStream.tsx`, `SourcesPanel.tsx`
- Test: `tests/unit/flags.test.ts`

**Interfaces:**
- Produces in `src/lib/server/flags.ts`: `getFlagsForIps(ips: ReadonlyArray<string>, now = Date.now()): Promise<Map<string, AttackerFlag[]>>` (unique IPs; cache hits from `getCached("flags:" + ip)`; misses read with `adminDb.getAll` in chunks of 50; each result cached 15 s; IPs without a document map to `[]`); `getFlagsForIp(ip): Promise<AttackerFlag[]>`; `noteCloudFromGeo(geo: Map<string, GeoInfo>, now = Date.now()): Promise<void>` (for each IP whose activity document exists and has `cloudCheckedAt === null`: set `flags.cloud = { provider }` when `cloudProvider(geo.org, geo.asn)` returns one, set `cloudCheckedAt = now`, save, invalidate `flags:` + ip; at most 20 writes per call).
- Produces `FlagChip({ flag }: { flag: AttackerFlag })` rendering `<span className={"badge " + FLAG_TINT[flag]}>` with the label text, and `FlagChips({ flags, max = 3 })` which renders the first `max` chips and a `+n` muted badge for the rest.
- The feed route: after geo, `const flags = await getFlagsForIps(ips)`, `void noteCloudFromGeo(geoMap)`, every item gets `flags: flags.get(ip) ?? []`. The snapshot: `flags` from `getFlagsForIps` over the hour and day IPs (capped at 200 like geo), `bruteForceFlags24h` from `countBruteForceFlags(now - DAY_MS)`, `void noteCloudFromGeo(geo)`.

- [ ] **Step 1: Write the failing tests**

```ts
it("reads flags for many addresses in one pass and caches them", async () => {
  await saveActivity({ ...emptyActivity("203.0.113.1", NOW), flags: { cloud: { provider: "AWS" } } });
  const m = await getFlagsForIps(["203.0.113.1", "203.0.113.2", "203.0.113.1"], NOW);
  expect(m.get("203.0.113.1")).toEqual(["cloud"]);
  expect(m.get("203.0.113.2")).toEqual([]);
  await saveActivity({ ...emptyActivity("203.0.113.1", NOW), flags: {} });
  expect((await getFlagsForIps(["203.0.113.1"], NOW)).get("203.0.113.1")).toEqual(["cloud"]);
  invalidate("flags:203.0.113.1");
  expect((await getFlagsForIps(["203.0.113.1"], NOW)).get("203.0.113.1")).toEqual([]);
});
it("decides the cloud flag once from geo data already fetched", async () => {
  await saveActivity(emptyActivity("203.0.113.3", NOW));
  const geo = new Map([["203.0.113.3", { ip: "203.0.113.3", org: "DigitalOcean, LLC", asn: "AS14061", country: null, countryCode: null, region: null, city: null, lat: null, lon: null, cachedAt: NOW }]]);
  await noteCloudFromGeo(geo, NOW);
  expect((await loadActivity("203.0.113.3")).flags.cloud).toEqual({ provider: "DigitalOcean" });
  await noteCloudFromGeo(new Map([["203.0.113.3", { ...geo.get("203.0.113.3")!, org: "Amazon" }]]), NOW + 1);
  expect((await loadActivity("203.0.113.3")).flags.cloud).toEqual({ provider: "DigitalOcean" });
  await noteCloudFromGeo(new Map([["203.0.113.9", geo.get("203.0.113.3")!]]), NOW);
  expect(dumpStore().ip_activity).toBe(1);
});
```

- [ ] **Step 2: Run to see them fail, implement, run again**

Run: `npx vitest run tests/unit/flags.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Build `FlagChip.tsx`, wire the feed route and the snapshot, show chips in `EventStream` (after the IP link) and `SourcesPanel` (under the IP row)**

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run test:e2e`
Expected: green.

```bash
git add src/lib/server/flags.ts src/app/dashboard/_components/FlagChip.tsx src/lib/liveTypes.ts src/app/api/live/feed/route.ts src/lib/server/liveSnapshot.ts src/app/dashboard/live/_components tests/unit/flags.test.ts
git commit -m "feat: batched flag reader, flag chips in the live stream and top sources"
```

### Task 16: Flags on the Overview, alerts, events and investigator

**Files:**
- Modify: `src/app/dashboard/page.tsx`, `src/app/dashboard/alerts/page.tsx`, `src/app/dashboard/events/page.tsx`, `src/app/dashboard/investigate/page.tsx`, `src/lib/server/investigate.ts` (`IpDossier.flags: AttackerFlag[]`), `src/lib/types.ts`

**Interfaces:**
- Consumes: `getFlagsForIps`, `getFlagsForIp`, `noteCloudFromGeo`, `FlagChips`.
- Produces: `IpDossier` gains `flags: AttackerFlag[]`; `investigateIp` fills it with `getFlagsForIp` and calls `noteCloudFromGeo` with its geo result.

- [ ] **Step 1: Overview**: the Top attackers table fills its Flags column from `topSources24h[i].flags`.
- [ ] **Step 2: Alerts list**: `AlertList` reads flags for `alerts.map(a => a.ip)` once and renders `FlagChips` after the source label when the alert has an IP.
- [ ] **Step 3: Events table**: new column Flags after IP, from `getFlagsForIps(ips)`; call `noteCloudFromGeo(geo)` without awaiting.
- [ ] **Step 4: Investigator**: a Flags row under the stats (`FlagChips` with `max = 6`, or the text "No flags" in muted text).
- [ ] **Step 5: Verify and commit**

Run: `npm run typecheck && npm run lint && npm run build && npm run test:e2e`
Expected: green (the investigate e2e checks still pass).

```bash
git add src/app/dashboard/page.tsx src/app/dashboard/alerts/page.tsx src/app/dashboard/events/page.tsx src/app/dashboard/investigate/page.tsx src/lib/server/investigate.ts src/lib/types.ts
git commit -m "feat: flag chips wherever an address appears"
```

## Part C: flood detection

### Task 17: The sliding window

**Files:**
- Create: `src/lib/floodWindow.ts`
- Test: `tests/unit/floodWindow.test.ts`

**Interfaces:**
- Produces: `interface FloodReport { ip: string; count: number; topPaths: string[] }`; `class FloodWindow { constructor(opts: { windowMs: number; threshold: number; maxIps: number; reportCooldownMs: number }); hit(ip: string, path: string, now: number): FloodReport | null; size(): number }`. A report is returned when, after recording the hit, the IP has strictly more than `threshold` hits inside `windowMs` and no report was returned for it in the last `reportCooldownMs`. `topPaths` are the three most hit paths in the window, most hit first. The map is bounded at `maxIps` by evicting the least recently hit address.

- [ ] **Step 1: Write the failing tests**

```ts
const w = () => new FloodWindow({ windowMs: 60_000, threshold: 120, maxIps: 3, reportCooldownMs: 5 * 60_000 });
it("reports once when an address passes the threshold inside the window", () => {
  const fw = w();
  let report: FloodReport | null = null;
  for (let i = 0; i < 121; i += 1) report = fw.hit("203.0.113.5", i % 2 ? "/admin" : "/.env", NOW + i * 100) ?? report;
  expect(report).toEqual({ ip: "203.0.113.5", count: 121, topPaths: ["/.env", "/admin"] });
  expect(fw.hit("203.0.113.5", "/admin", NOW + 13_000)).toBeNull();
  expect(fw.hit("203.0.113.5", "/admin", NOW + 13_000 + 5 * 60_000 + 1)).not.toBeNull();
});
it("forgets hits that left the window", () => {
  const fw = w();
  for (let i = 0; i < 120; i += 1) fw.hit("203.0.113.5", "/", NOW + i);
  expect(fw.hit("203.0.113.5", "/", NOW + 61_000)).toBeNull();
});
it("evicts the least recently seen address past the cap", () => {
  const fw = w();
  fw.hit("a", "/", NOW); fw.hit("b", "/", NOW + 1); fw.hit("c", "/", NOW + 2);
  fw.hit("a", "/", NOW + 3);
  fw.hit("d", "/", NOW + 4);
  expect(fw.size()).toBe(3);
  for (let i = 0; i < 121; i += 1) fw.hit("b", "/", NOW + 10 + i);
  expect(fw.size()).toBe(3);
});
```

- [ ] **Step 2: Run to see them fail, implement, run again**

Run: `npx vitest run tests/unit/floodWindow.test.ts`
Expected: FAIL then PASS. Per address keep `{ times: number[]; paths: Map<string, number>; reportedAt: number | null }`; prune `times` from the front while older than `now - windowMs` and decrement the path counts as entries leave (store the path next to each time), delete and re insert the key on every hit so the Map's insertion order is the recency order, and evict `map.keys().next().value` when the size passes `maxIps`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/floodWindow.ts tests/unit/floodWindow.test.ts
git commit -m "feat: bounded sliding window for per address request counting"
```

### Task 18: Middleware counting, the internal flood route and the flood alert

**Files:**
- Create: `src/app/api/internal/flood/route.ts`
- Modify: `src/middleware.ts`, `src/lib/server/detections.ts`, `.env.example`
- Test: `tests/unit/flood.test.ts`, `tests/unit/detections.test.ts`

**Interfaces:**
- Produces in `src/middleware.ts`: `isFloodExempt(pathname: string): boolean` (exported; true for `/_next/static`, `/_next/image`, `/favicon.ico`, `/robots.txt`, `/api/internal/flood`, `/api/live/feed`, `/api/live/stats`); a module level `floodWindow = new FloodWindow({ windowMs: 60_000, threshold: floodThreshold(), maxIps: 2000, reportCooldownMs: 5 * 60_000 })` where `floodThreshold()` parses `FLOOD_PER_IP_PER_MIN` with default 120; `middleware(req, event: NextFetchEvent)` counts before any other branch: `const ip = ipFromHeaders(req.headers, envTrust())`, when `ip` and not exempt, `const report = floodWindow.hit(ip, pathname, Date.now())`, and when a report comes back and a secret exists (`INTERNAL_SECRET ?? CRON_SECRET`), `event.waitUntil(fetch(new URL("/api/internal/flood", req.url), { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": secret }, body: JSON.stringify(report) }).catch(() => undefined))`.
- Produces the route `POST /api/internal/flood` (`runtime = "nodejs"`): rejects with 401 unless `x-internal-secret` equals the secret under `timingSafeEqual` with equal lengths; 400 unless the body parses as `{ ip: string (isIp), count: integer 1 to 1_000_000, topPaths: string[] of at most 3 entries each at most 200 characters }`; then `await recordFlood(body)` and answers `{ ok: true }`.
- Produces in `detections.ts`: `recordFlood(report: FloodReport): Promise<void>` which calls `recordSecurityEvent({ type: "flood.detected", severity: "high", message: "HTTP flood on " + path + ": " + count + " req/min from " + ip, ip, route: path, metadata: { count, topPaths: topPaths.join(" ") } })` with `path = topPaths[0] ?? "/"`; and the `flood.detected` branch of `applyDetections`: set `flags.flood` (`since` kept when inside 24 h, `peakPerMinute = max(old, count)`, `lastAt = now`, `path`), create the alert titled exactly the event message with `severity: "high"`, `source: DETECTION_SOURCE`, unless `floodAlertAt` is inside the last 30 minutes, in which case `patchAlert` the title with the new peak; always `suppressEventAlert = true` for this type; push `"flood"` to `raised` when the flag was absent or older than 24 h.
- `.env.example` gains `INTERNAL_SECRET=` (comment: shared secret between the edge middleware and the flood route, falls back to CRON_SECRET) and `FLOOD_PER_IP_PER_MIN=120`.

- [ ] **Step 1: Write the failing tests**

`tests/unit/flood.test.ts`:
```ts
it("exempts static assets, the polling routes and itself", () => {
  for (const p of ["/_next/static/chunk.js", "/_next/image", "/favicon.ico", "/robots.txt", "/api/internal/flood", "/api/live/feed", "/api/live/stats"]) expect(isFloodExempt(p)).toBe(true);
  for (const p of ["/", "/admin", "/.env", "/api/events", "/dashboard/live", "/api/auth/session"]) expect(isFloodExempt(p)).toBe(false);
});
it("the internal route refuses a bad secret and a bad body, and records a flood", async () => {
  process.env.INTERNAL_SECRET = "s3cret";
  const call = (headers: Record<string, string>, body: unknown) => POST(new NextRequest("http://localhost/api/internal/flood", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
  expect((await call({ "x-internal-secret": "wrong" }, {})).status).toBe(401);
  expect((await call({ "x-internal-secret": "s3cret" }, { ip: "nope", count: 5, topPaths: [] })).status).toBe(400);
  expect((await call({ "x-internal-secret": "s3cret" }, { ip: "203.0.113.5", count: 340, topPaths: ["/admin", "/.env"] })).status).toBe(200);
  const events = await listRecentEvents(10);
  expect(events[0]).toMatchObject({ type: "flood.detected", ip: "203.0.113.5", route: "/admin" });
  const alerts = (await listRecentAlerts(10)).filter((a) => a.source === "detection");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].title).toBe("HTTP flood on /admin: 340 req/min from 203.0.113.5");
  expect((await listRecentAlerts(10)).filter((a) => a.source === "flood.detected")).toHaveLength(0);
});
```

`tests/unit/detections.test.ts` additions:
```ts
it("dedupes the flood alert for thirty minutes and keeps the peak", async () => {
  await recordFlood({ ip: IP, count: 200, topPaths: ["/admin"] });
  await recordFlood({ ip: IP, count: 340, topPaths: ["/admin"] });
  const alerts = (await listRecentAlerts(10)).filter((a) => a.source === "detection");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].title).toBe("HTTP flood on /admin: 340 req/min from 203.0.113.77");
  expect((await loadActivity(IP)).flags.flood?.peakPerMinute).toBe(340);
});
it("suppresses per attempt alerts from a flooding address", async () => {
  await recordFlood({ ip: IP, count: 200, topPaths: ["/wp-login.php"] });
  await recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "try", ip: IP, route: "/wp-login.php" });
  expect((await listRecentAlerts(10)).filter((a) => a.source === "honeypot.credentials")).toHaveLength(0);
});
```

- [ ] **Step 2: Run to see them fail, implement the route, `recordFlood`, the detection branch and the middleware, run again**

Run: `npx vitest run tests/unit/flood.test.ts tests/unit/detections.test.ts`
Expected: FAIL then PASS. The middleware import of `src/lib/floodWindow.ts` and `src/lib/ip.ts` must pull in nothing from `node:`; `npm run build` fails loudly if it does.

- [ ] **Step 3: Verify and commit**

Run: `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run test:e2e`
Expected: green; the existing stealth and decoy assertions untouched.

```bash
git add src/middleware.ts src/app/api/internal/flood/route.ts src/lib/server/detections.ts .env.example tests/unit/flood.test.ts tests/unit/detections.test.ts
git commit -m "feat: flood detection in the edge middleware with one alert per address"
```

### Task 19: Storm counts and the Traffic storm banner

**Files:**
- Create: `src/app/dashboard/live/_components/TrafficStormBanner.tsx`
- Modify: `src/lib/server/liveSnapshot.ts`, `src/lib/server/detections.ts`, `src/app/dashboard/live/_components/LiveConsole.tsx`
- Test: `tests/unit/storm.test.ts`

**Interfaces:**
- Produces in `detections.ts`: `countEventsSince(sinceMs: number): Promise<number>` (count aggregation on `security_events` where `createdAt >= sinceMs`); `recentFloodFlags(sinceMs: number, limit = 5): Promise<{ ip: string; peakPerMinute: number; path: string | null; lastAt: number }[]>` (query `ip_activity` where `flags.flood.lastAt >= sinceMs`, ordered by that field descending; single field range, no composite index needed).
- `getLiveSnapshot` fills `lastMinuteCount = countEventsSince(now - MINUTE_MS)`, `hourCount = countEventsSince(now - HOUR_MS)`, `floodFlags = recentFloodFlags(now - 10 * MINUTE_MS)` in the same `Promise.all`.
- Produces `TrafficStormBanner({ storm, canRespond }: { storm: StormStatus; canRespond: boolean })` client component: renders nothing when `!storm.active` or when dismissed; copy: heading "Traffic storm", line "`perMinute` requests in the last minute against an hourly average of `hourAverage`", then one row per `storm.ips` entry with the IP (link to the investigator), its path, its peak and a Block button (`BlockIpButton` style, visible only when `canRespond`); a Dismiss button; dismissed state resets when `storm.ips` changes or `storm.active` flips from false to true. Rose border, `sev-critical` tint at 10 percent.

- [ ] **Step 1: Write the failing test `tests/unit/storm.test.ts`**

```ts
it("counts events in a window and lists fresh flood flags newest first", async () => {
  for (let i = 0; i < 40; i += 1) await recordSecurityEvent({ type: "honeypot.trigger", severity: "medium", message: "x", ip: "203.0.113." + (i % 5), route: "/.env" });
  expect(await countEventsSince(Date.now() - 60_000)).toBe(40);
  await recordFlood({ ip: "203.0.113.1", count: 150, topPaths: ["/admin"] });
  await recordFlood({ ip: "203.0.113.2", count: 300, topPaths: ["/.env"] });
  const flags = await recentFloodFlags(Date.now() - 10 * 60_000);
  expect(flags.map((f) => f.ip)).toEqual(["203.0.113.2", "203.0.113.1"]);
  expect(flags[0]).toMatchObject({ peakPerMinute: 300, path: "/.env" });
  const snap = await getLiveSnapshot();
  expect(snap.storm.active).toBe(true);
  expect(snap.storm.ips.map((f) => f.ip)).toEqual(["203.0.113.2", "203.0.113.1"]);
});
```

- [ ] **Step 2: Run to see it fail, implement, run again**

Stub `fetch` as in `detections.test.ts` so the snapshot's geo lookups fail at once.

Run: `npx vitest run tests/unit/storm.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Mount the banner at the top of `LiveConsole` (above the map band)**

`LiveConsole` needs `canRespond`: pass it from `live/page.tsx` via `currentUserCanRespond()`.

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run test:e2e`
Expected: green.

```bash
git add src/lib/server/liveSnapshot.ts src/lib/server/detections.ts src/app/dashboard/live tests/unit/storm.test.ts
git commit -m "feat: traffic storm banner driven by count aggregations and fresh flood flags"
```

## Part D: palette, settings, tests and docs

### Task 20: Command palette

**Files:**
- Create: `src/lib/palette.ts`, `src/app/dashboard/_components/CommandPalette.tsx`
- Modify: `src/app/dashboard/_components/CommandBar.tsx`, `src/app/dashboard/layout.tsx`
- Test: `tests/unit/palette.test.ts`

**Interfaces:**
- Produces in `palette.ts` (pure): `interface Command { id: string; label: string; hint?: string; href: string; group: "Pages" | "Actions" | "Alerts" }`; `pageCommands(groups: NavGroup[]): Command[]`; `ipCommands(query: string, canBlock: boolean): Command[]` (when `isIp(query.trim())`: Investigate at `/dashboard/investigate?ip=` and, when `canBlock`, Block at `/dashboard/blocklist?ip=`); `alertCommands(alerts: AlertItem[]): Command[]` (label is the title, hint is the severity, href the alert page); `fuzzyScore(query: string, label: string): number` (0 when the query's characters do not appear in order, otherwise higher for consecutive matches and matches at word starts); `matchCommands(query: string, commands: Command[], limit = 12): Command[]` (empty query returns the Pages group in order; otherwise sorted by score, ties by label).
- Produces `CommandPalette({ groups, canBlock }: { groups: NavGroup[]; canBlock: boolean })` client component: a trigger button styled as the search field (replaces the search form in `CommandBar`'s `searchSlot`), opens on click or `Ctrl K` / `Cmd K` (`keydown` on `window`, `preventDefault`), closes on Escape or backdrop click; `role="dialog"` with an input (`role="combobox"`), a `role="listbox"` of results grouped by `group`, arrow keys move the active option, Enter navigates with `router.push`, the ten newest alerts are fetched from `/api/alerts` once per open. No `dangerouslySetInnerHTML`, no `eval`.
- `BlocklistActions` reads `?ip=` from `useSearchParams()` as the initial IP value.

- [ ] **Step 1: Write the failing tests**

```ts
it("offers investigate and block for an ip, block only for responders", () => {
  expect(ipCommands(" 203.0.113.5 ", false).map((c) => c.label)).toEqual(["Investigate 203.0.113.5"]);
  expect(ipCommands("203.0.113.5", true).map((c) => c.label)).toEqual(["Investigate 203.0.113.5", "Block 203.0.113.5"]);
  expect(ipCommands("hello", true)).toEqual([]);
});
it("matches fuzzily and ranks word starts first", () => {
  const cmds = pageCommands(NAV_GROUPS);
  expect(matchCommands("lc", cmds)[0].label).toBe("Live console");
  expect(matchCommands("inv", cmds)[0].label).toBe("Investigate");
  expect(matchCommands("zzz", cmds)).toEqual([]);
  expect(matchCommands("", cmds).map((c) => c.label)).toEqual(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label)));
});
```

- [ ] **Step 2: Run to see them fail, implement `palette.ts`, run again**

Run: `npx vitest run tests/unit/palette.test.ts`
Expected: FAIL then PASS.

- [ ] **Step 3: Build the component, mount it in the command bar, prefill the blocklist form from `?ip=`**

`layout.tsx` passes `canBlock = canRespond(role.role)` and `groups`.

- [ ] **Step 4: Verify and commit**

Run: `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run test:e2e`
Expected: green. In the dev server Ctrl K opens the palette, typing an IP shows Investigate and Block, Enter navigates.

```bash
git add src/lib/palette.ts src/app/dashboard/_components/CommandPalette.tsx src/app/dashboard/_components/CommandBar.tsx src/app/dashboard/layout.tsx src/app/dashboard/blocklist/_components/BlocklistActions.tsx tests/unit/palette.test.ts
git commit -m "feat: command palette for pages, addresses and the newest alerts"
```

### Task 21: Detections card and API

**Files:**
- Create: `src/app/api/detections/route.ts`, `src/app/dashboard/integrations/_components/DetectionsForm.tsx`
- Modify: `src/app/dashboard/integrations/page.tsx`
- Test: `tests/e2e/run.mjs` (role gate)

**Interfaces:**
- Produces `GET /api/detections` returning `{ settings: DetectionSettings, flood: { perMinute: number } }` and `PUT /api/detections` accepting the `parseDetectionInput` shape, both behind the same `gate()` as `src/app/api/integrations/route.ts` (403 for roles that fail `canManageIntegrations`).
- Produces `DetectionsForm({ initial, floodPerMinute })`: number inputs for brute force threshold, window (minutes) and alert dedupe (hours), a three way auto block control (Use environment, On, Off) with its threshold, the flood value as read only text with the note "Set FLOOD_PER_IP_PER_MIN in the environment; the edge middleware cannot read settings", and the sentence "Site wide floods that stay under the per address line are not detected yet." Save calls `PUT` and shows the server's error sentence verbatim on failure.
- The Integrations page gains a "Detections" section between Deployment status and Alert webhook.

- [ ] **Step 1: Add the e2e checks** in the existing integrations block: a viewer session gets 403 from `GET /api/detections`; the admin session gets 200 with `settings.bruteForceThreshold === 5`; `PUT` with `{ bruteForceThreshold: 2 }` returns 400; `PUT` with `{ bruteForceThreshold: 6, bruteForceWindowMin: 10, alertDedupeHours: 6, autoBlockEnabled: null, autoBlockThreshold: 8 }` returns 200 and the following `GET` shows 6.
- [ ] **Step 2: Implement the route and the form, add the section to the page**
- [ ] **Step 3: Verify and commit**

Run: `npm run typecheck && npm run lint && npm run build && npm run test:e2e`
Expected: green including the four new checks.

```bash
git add src/app/api/detections/route.ts src/app/dashboard/integrations tests/e2e/run.mjs
git commit -m "feat: detections card with editable brute force and auto block thresholds"
```

### Task 22: End to end brute force and flood scenarios

**Files:**
- Modify: `tests/e2e/run.mjs`

- [ ] **Step 1: Set the secret for the booted server**: add `INTERNAL_SECRET: "e2e-internal-secret"` to the spawn env.
- [ ] **Step 2: Brute force scenario** (new block "Brute force flag" after the live console block): six `POST /wp-login.php` form posts (`log=admin&pwd=guess` + index, `content-type: application/x-www-form-urlencoded`, `x-forwarded-for: 203.0.113.150`, `referer` the public path) 50 ms apart; then:
  - `check("sixth attempt still answers like WordPress", res.status === 303)`;
  - feed: `GET /api/live/feed?limit=50` with the admin cookie; `check("live feed carries the BRUTE FORCE flag", items.some(it => it.ip === "203.0.113.150" && it.flags.includes("bruteForce")))`;
  - `check("a detection.flagged row appears in the stream", items.some(it => it.type === "detection.flagged" && it.ip === "203.0.113.150"))`;
  - alerts: `GET /api/alerts`; `brute = alerts.filter(a => a.source === "detection" && a.ip === "203.0.113.150")`; `check("exactly one brute force alert", brute.length === 1 && /^Brute force against \/wp-login\.php from 203\.0\.113\.150 \(6 attempts in \d+ min\)$/.test(brute[0].title), JSON.stringify(brute.map(b => b.title)))`;
  - `check("no per attempt alert after the flag", alerts.filter(a => a.source === "honeypot.credentials" && a.ip === "203.0.113.150").length === 4)`;
  - `check("investigator shows the flag", (await (await get("/dashboard/investigate?ip=203.0.113.150", { headers: A })).text()).includes("BRUTE FORCE"))`.
- [ ] **Step 3: Flood scenario** (block "Flood detection"): 150 `GET /.env` requests with `x-forwarded-for: 203.0.113.151` sent in batches of 25 with `Promise.all`; wait 1.5 s; then `check("flood.detected event recorded", events.some(e => e.type === "flood.detected" && e.ip === "203.0.113.151"))` from `/api/events`, `check("one flood alert", floodAlerts.length === 1 && floodAlerts[0].title.startsWith("HTTP flood on /.env:"))`, `check("stats report the storm", stats.storm.active === true && stats.storm.ips.some(f => f.ip === "203.0.113.151"))` from `/api/live/stats`, and `check("a wrong internal secret is refused", (await post("/api/internal/flood", { ip: "203.0.113.9", count: 500, topPaths: ["/"] }, { "x-internal-secret": "nope" })).status === 401)`.
- [ ] **Step 4: Run the whole suite**

Run: `npm run build && npm run test:e2e`
Expected: every check passes, `0 failed`. If the flood block flakes because the middleware report arrives late, raise the wait to 3 s once; do not loosen the assertions.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/run.mjs
git commit -m "test: brute force and flood scenarios end to end"
```

### Task 23: Screenshot script

**Files:**
- Create: `scripts/shoot.mjs`
- Modify: `package.json` (devDependency `puppeteer`, script `shoot`), `.github/workflows/ci.yml` (`PUPPETEER_SKIP_DOWNLOAD: "1"` on the `npm ci` step), `.gitignore` (`tests/visual/out/`)

- [ ] **Step 1: Write `scripts/shoot.mjs`**: boots `next start` on a free port with the same env as the e2e runner, creates a session cookie by posting the fake token `fake:shoot:ops@example.com:Ops` to `/api/auth/session`, then for each of `/`, `/login`, `/dashboard`, `/dashboard/live`, `/dashboard/alerts`, `/dashboard/events`, `/dashboard/incidents`, `/dashboard/honeypots`, `/dashboard/tripwires`, `/dashboard/blocklist`, `/dashboard/scanner`, `/dashboard/investigate?ip=203.0.113.5`, `/dashboard/integrations`, at 360x800, 768x1024, 1024x1366 and 1440x900, with the `sentinel-theme` cookie set to `dark` then `light`: records console errors and page errors, measures `document.documentElement.scrollWidth > window.innerWidth`, saves `tests/visual/out/<page>-<width>-<shift>.png`, and at the end prints a table and exits 1 when any page had an error or horizontal overflow.
- [ ] **Step 2: Run it**

Run: `npm run build && npm run shoot`
Expected: exit 0, 104 images in `tests/visual/out`. Fix any overflow or console error it reports in the page that owns it before moving on.

- [ ] **Step 3: Commit**

```bash
git add scripts/shoot.mjs package.json package-lock.json .github/workflows/ci.yml .gitignore
git commit -m "test: screenshot sweep at four sizes in both shifts"
```

### Task 24: Docs, environment, cleanup and the final run

**Files:**
- Modify: `README.md` (Design, Testing, Alert notifications sections), `.env.example`, `docs/design/obsidian-gold.md` (new)

- [ ] **Step 1: README**: rewrite the Design section for Obsidian Gold (Night default, Day twin, icon rail, command bar, palette, the map on OpenFreeMap tiles with no key, flags and what each means, the brute force and flood rules with their defaults and where to change them). Testing section: mention the brute force and flood e2e scenarios and `npm run shoot`. Add one paragraph on `INTERNAL_SECRET` and `FLOOD_PER_IP_PER_MIN`.
- [ ] **Step 2: `docs/design/obsidian-gold.md`**: the token tables from the spec, the Stitch project name and screen titles, the map style palette, and the rule list for flags.
- [ ] **Step 3: Cleanup**: `grep -rn "WorldMap\|d3-geo\|topojson\|fontsource" src tests package.json` returns nothing; `grep -rnP "\x{2014}|\x{2013}" src docs README.md` returns nothing (use `node -e` with a regex if grep -P is unavailable on Windows).
- [ ] **Step 4: Final verification**

Run: `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e && npm run shoot`
Expected: all green.

- [ ] **Step 5: Commit, push, open the pull request, pull into the local clone**

```bash
git add README.md .env.example docs/design/obsidian-gold.md
git commit -m "docs: obsidian gold design notes, detections and environment"
git push -u origin feat/obsidian-gold
gh pr create --title "Obsidian Gold redesign, attacker flags, brute force and flood detection" --body-file docs/superpowers/specs/2026-12-25-obsidian-gold-redesign-design.md
```

Then in `C:\bps-audit\BulletProof-Sentinel`: `git fetch origin && git checkout feat/obsidian-gold`.

---

## Self review notes

- Spec coverage: goals 1 to 7 map to Tasks 1 to 7 (look and map), 8 to 16 (flags, brute force), 17 to 19 (flood, storm), 20 (palette), 21 (settings), 22 to 24 (tests, screenshots, docs). The Firestore index file needs no change: every new query filters and orders on one field.
- Type consistency: `AttackerFlag` is declared once in `types.ts` (Task 5) and used by `flags.ts`, `liveTypes.ts`, `ipActivity.ts` and the pages; `IpActivityDoc` and `IpFlags` come from `ipActivity.ts` (Task 8); `DetectionOutcome.activity` is the same `IpActivityDoc` that `applyAutoRules` accepts; `FloodReport` is shared by the middleware, the route and `recordFlood`.
- Proportion: the plan carries signatures, values and tests, not bodies; the only algorithms spelled out are the style recolouring, the sliding window bookkeeping and the detection rule order, which the signatures alone would not fix.
