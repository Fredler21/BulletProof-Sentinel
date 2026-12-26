/**
 * Flood settings from the environment, in one place for the edge middleware,
 * the internal flood route and the Detections card. This module must import
 * nothing: the edge middleware uses it.
 */

export const DEFAULT_FLOOD_PER_MINUTE = 120;

/** A positive whole number written in digits; anything else ("200abc", "1e3") gives the default. */
export function parseFloodPerMinute(raw: string | undefined): number {
  const v = (raw ?? "").trim();
  if (!/^[0-9]+$/.test(v)) return DEFAULT_FLOOD_PER_MINUTE;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : DEFAULT_FLOOD_PER_MINUTE;
}

/** FLOOD_PER_IP_PER_MIN: requests per minute from one address before it counts as a flood. */
export function floodPerMinute(): number {
  return parseFloodPerMinute(process.env.FLOOD_PER_IP_PER_MIN);
}

/** The flood report secret: INTERNAL_SECRET, or CRON_SECRET when that is unset or empty. */
export function floodSecret(): string | undefined {
  return process.env.INTERNAL_SECRET || process.env.CRON_SECRET || undefined;
}
