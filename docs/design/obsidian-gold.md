# Obsidian Gold design notes

Obsidian Gold is the visual system of the Bulletproof Sentinel console: near black panels, warm off white text, and one gold accent that is rationed. This page holds everything a designer needs to rebuild the look. Tokens live in `src/app/globals.css` as CSS variables and are mapped to Tailwind class names in `tailwind.config.ts`.

Rules that apply to every screen:

* Night shift is the default. A cookie set to `light` keeps Day shift. The Live console is always dark.
* Gold is for active navigation, the primary button, the live pulse, key numbers and chart lines. Never a gold surface.
* Medium severity colour appears only inside chips, never as a surface, so it never competes with gold.
* A chip never appears without its text label.

## Night shift tokens

| Token | Value |
| --- | --- |
| Canvas | `#0b0b0d` |
| Panel | `#141417` |
| Panel hover | `#1a1a1e` |
| Border | `#232328` |
| Strong border | `#2f2f36` |
| Text | `#f5f4f0` |
| Secondary text | `#a3a39e` |
| Muted text | `#6f6f6a` |
| Gold | `#e3b341` |
| Gold hover | `#f0c75e` |
| Gold muted fill | `rgba(227, 179, 65, 0.12)` |
| On gold (text on a gold button) | `#1a1300` |

| Severity | Night value |
| --- | --- |
| Critical | `#ff5c7a` |
| High | `#ff8f4d` |
| Medium | `#f2c14e` |
| Low | `#4fb3ff` |
| Healthy | `#3dd6b8` |

## Day shift tokens

| Token | Value |
| --- | --- |
| Canvas | `#f6f5f2` |
| Card | `#ffffff` |
| Border | `#ebe9e4` |
| Strong border | `#d6d3cd` |
| Ink | `#1c1917` |
| Secondary text | `#57534e` |
| Muted text | `#a8a29e` |
| Gold (darker than Night; passes on white for large text and icons only) | `#b8860b` |
| On gold | `#1a1300` |

White on the Day gold is about 3.3:1, too low for button labels, so text on gold is near black (about 5.7:1). Night shift already used it.

| Severity | Day value | Day chip text |
| --- | --- | --- |
| Critical | `#dc2626` | `#b91c1c` |
| High | `#ea580c` | `#9a3412` |
| Medium | `#ca8a04` | `#854d0e` |
| Low | `#0284c7` | `#0369a1` |
| Healthy | `#0f766e` | `#115e59` |
| Gold (accent chips such as TOR EXIT) | `#b8860b` | `#856108` |

Chips are 11px text over a 10% tint of their own colour. On Day the severity colours measure only about 2.7:1 to 4.1:1 there, so chip text uses the deeper shades above, which clear 4.5:1 on white cards and on the canvas. Dots, bars and borders keep the severity values, and Night chips are unchanged.

## Fonts

| Use | Family |
| --- | --- |
| Headlines | Sora |
| Body and interface | Inter |
| IPs, paths, hashes, timestamps, event types | JetBrains Mono |

All three load through `next/font/google`, never a font CDN. Use tabular numerals on every figure. Headlines stay small: 28px page titles, 32px for the one big number on the Overview.

## Shape

| Element | Radius |
| --- | --- |
| Cards and tiles | 12px |
| Buttons and inputs | 10px |
| Pills and status dots | 999px |

Cards are flat: a 1px border, no drop shadow, and on Night shift a faint 1px top highlight at 4% white. No gradients on buttons.

## Shell

* **Desktop and tablet:** a 64px icon only rail on the left. The shield mark sits at the top, then icons grouped by thin dividers in the order Monitor, Defend, Assess, Intelligence, Admin (admin groups appear per role). The active item has a gold icon and a 2px gold bar on the left edge. Hovering or focusing an icon shows a tooltip with its label. In windows up to 920px tall the rail tightens its spacing so all seventeen items of a super admin fit a 900px window, and in anything shorter the list scrolls with its scrollbar hidden.
* **Command bar:** 56px tall across the top. It holds the wordmark, the command palette trigger styled as a search field ("Search, jump or ask... Ctrl K"), the global threat level pill (calm, elevated, critical), the Night and Day toggle, a bell with the open alert count, and the avatar menu with sign out.
* **Phone:** the bottom tab bar and the More sheet stay, restyled with the tokens. The active tab is gold.
* **Overview:** a bento grid of mixed tile sizes with 20px gutters. Threat picture (4 columns, 2 rows), Open alerts (4 columns), Where attacks come from (4 columns, the map plus the top five countries), Top attackers (8 columns), Decoys (4 columns, the seven traps with status dot, name, path and hits), and a full width Live stream with a gold Live pulse.
* **Charts:** a gold area with a soft fade for a single series, severity colours for stacked bars, a faint grid in the border colour, monospace axis labels.
* **Landing and sign in:** an obsidian hero band with a thin gold glow line and a gold primary button.

## Attack map

The map is MapLibre GL on free OpenFreeMap vector tiles. It needs no key and no account. Two style sheets ship as JSON files in the repo, so the palette belongs to the app and not to the tile provider.

| Style | Look |
| --- | --- |
| Day | Derived from the Positron look: pale land, light water, grey labels |
| Night | Land `#0f0f12`, water `#141418`, roads `#232328`, muted labels |

Attack sources are a GeoJSON source drawn as three circle layers (halo, body, pulse ring). Each bubble is coloured by the worst severity seen from that source and sized by event count on a square root scale. One gold marker shows the home node. Hovering a bubble shows IP, city, country, org and flags, inserted as text and never as HTML. Clicking flies the map to that city and links to the investigator. A dark glass card floats over the left side with the key numbers, a small legend ("Last hour · 97 sources" on the Live console, "Last 24 hours · 97 sources" on the Overview) and minimal zoom controls. Phones narrower than 480px show the top countries list instead of the map.

The Content Security Policy gains exactly two things for the map: `connect-src https://tiles.openfreemap.org` and `worker-src 'self' blob:`.

## Attacker flags

Each flag is a chip with a tint and a text label, shown wherever an address appears.

| Flag | Rule | Shown |
| --- | --- | --- |
| BRUTE FORCE | 5 failed logins in a sliding 10 minutes (decoy logins and the real sign in) | 24 hours after the last attempt |
| FLOOD | More than 120 requests a minute from one address | 24 hours after the last report |
| SCANNER | 3 or more different decoy paths from one address within 5 minutes | 24 hours after the last hit |
| TOR EXIT | The address is on the Tor exit list, fetched by the daily cron | While present |
| REPEAT OFFENDER | Seen on 3 or more different days | While present |
| CLOUD | The geo lookup's org or ASN matches a hosting provider (AWS, Azure, Google, DigitalOcean, Hetzner, OVH, Linode, Vultr, M247, Hostinger) | While present |

A request with no usable client address (no forwarded header, a direct hit, loopback) is never counted, flagged or blocked. An event whose address was reported by the caller rather than seen by the server never raises a flag.

Each server instance caches an address's flags for 15 seconds, and a new flag clears that cache only on the instance that raised it, so on another instance a new chip can take up to 15 seconds to appear.

### Brute force rules

* Counted: every decoy login post (`honeypot.credentials`) and every failed real sign in (`auth.login.failure`, sent by a small beacon from the sign in page).
* Defaults: threshold 5 attempts, window 10 minutes, one detection alert per address per 6 hours. Allowed ranges: threshold 3 to 50, window 5 to 60 minutes, dedupe 1 to 24 hours. Edited on the Detections card of the Integrations page.
* Attempts below the threshold still raise their own alert each, so with the defaults the first four attempts make four per attempt alerts. The fifth raises the flag and one detection alert. From then on attempts record as events but create no alert of their own, and the detection alert's title and count update instead, so six attempts produce five alerts in all: four per attempt alerts and one detection alert.
* The detection alert is high severity, titled like "Brute force against /wp-login.php from 185.220.101.47 (5 attempts in 3 min)".
* A successful sign in from an address whose flag is under an hour old turns the open alert critical and retitles it "Brute force followed by a successful sign in from ...".
* Auto block is a separate rule with its own higher threshold (8 in 15 minutes). It is off unless enabled on the same card, with `AUTO_BLOCK_ENABLED` as the fallback.

### Flood rules

* Counted in the edge middleware, in memory, per address over a sliding 60 seconds, bounded at 2,000 addresses. No Firestore write happens per request.
* Default limit: 120 requests a minute, set by the `FLOOD_PER_IP_PER_MIN` environment variable. The card on the Integrations page shows it read only.
* Not counted: static assets, the internal flood route, and the Live console polling routes. Decoy paths and `/api/*` are counted.
* Paths ending in a static file extension (`.png`, `.jpg`, `.svg`, `.ico`, `.webp`, `.txt`, `.xml`, `.woff` and the like) never reach the middleware, so the flood counter never sees them, decoy or not.
* The console keeps its own traffic low: rail links and the links repeated on every row (addresses, alerts, events, decoys, top sources) do not prefetch, while page level links such as View all keep prefetching. A quick minute of browsing measured 12 requests against the 120 limit on 2026-12-25 (Overview, Alerts, Events, one investigation, Live and Honeypots at 1440 by 900, scrolling each, with 60 seeded attacker addresses; static chunks, map styles, the icon and the Live polling routes left out of the count).
* On crossing the limit the middleware sends one fire and forget report to `/api/internal/flood`, authenticated with `INTERNAL_SECRET` (falling back to `CRON_SECRET`).
* The route records a high severity `flood.detected` event, sets the flag, and raises one alert titled like "HTTP flood on /admin: 340 req/min from 45.155.205.233" with a Block action, once per address per 30 minutes.
* The Live console shows a Traffic storm banner when a flood flag is under 10 minutes old, or when the current minute holds more than 5 times the trailing hourly per minute average with at least 30 events in it. It names the rate, the top paths and the addresses, offers Block for each, and can be dismissed until the next trigger.

## Stitch references

The reference screens live in the Stitch project named **Bulletproof Sentinel AI**:

* "Bulletproof Sentinel - Overview (Obsidian Gold)"
* "Bulletproof Sentinel - Overview (Obsidian Gold · Realtime Map)"

The middle dot in the second title is part of the Stitch title.
