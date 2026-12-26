export const DAY_MS = 24 * 60 * 60_000;
export const SCANNER_WINDOW_MS = 5 * 60_000;
export const SCANNER_MIN_PATHS = 3;
export const REPEAT_MIN_DAYS = 3;

const MAX_PATHS = 20;
const MAX_DAYS = 30;
const MAX_ATTEMPTS = 50;

export function pushRecentPath(
  paths: { path: string; at: number }[],
  path: string,
  now: number,
): { path: string; at: number }[] {
  const kept = paths.filter((p) => now - p.at <= SCANNER_WINDOW_MS);
  kept.push({ path, at: now });
  return kept.slice(-MAX_PATHS);
}

export function distinctRecentPaths(paths: { path: string; at: number }[], now: number): number {
  return new Set(paths.filter((p) => now - p.at <= SCANNER_WINDOW_MS).map((p) => p.path)).size;
}

export function pushDay(days: string[], now: number): string[] {
  const day = new Date(now).toISOString().slice(0, 10);
  if (days.includes(day)) return days.slice(-MAX_DAYS);
  return [...days, day].slice(-MAX_DAYS);
}

export function pushLoginAttempt(attempts: number[], now: number, windowMs: number): number[] {
  const kept = attempts.filter((t) => now - t <= windowMs);
  kept.push(now);
  return kept.slice(-MAX_ATTEMPTS);
}

/**
 * Each name must start a word, so "Dawson" or "Lawson" is not AWS, and
 * Google's home broadband (Google Fiber) is not Google Cloud. The end of a
 * name stays open where org strings run words together ("amazonaws",
 * "OVHcloud").
 */
export const CLOUD_PROVIDERS: { match: RegExp; name: string }[] = [
  { match: /\b(amazon|aws)/i, name: "AWS" },
  { match: /\b(microsoft|azure)/i, name: "Azure" },
  { match: /\bgoogle\b(?!\s*fiber)/i, name: "Google Cloud" },
  { match: /\bdigital\s*ocean/i, name: "DigitalOcean" },
  { match: /\bhetzner/i, name: "Hetzner" },
  { match: /\bovh/i, name: "OVH" },
  { match: /\b(linode|akamai)/i, name: "Linode" },
  { match: /\b(vultr|choopa)/i, name: "Vultr" },
  { match: /\bm247\b/i, name: "M247" },
  { match: /\bhostinger/i, name: "Hostinger" },
];

export function cloudProvider(org: string | null, asn: string | null): string | null {
  const text = [org, asn].filter(Boolean).join(" ");
  if (!text) return null;
  return CLOUD_PROVIDERS.find((p) => p.match.test(text))?.name ?? null;
}
