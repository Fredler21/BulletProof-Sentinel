/**
 * Honeypot presentation mode.
 *
 * By default the decoys are playful: they taunt the visitor and announce that
 * they are a Sentinel trap. That is fun for demos but it also tells a real
 * attacker exactly what they hit. Set HONEYPOT_STEALTH=true in production to
 * serve plain, believable responses with no Sentinel branding, no taunts and
 * no X-Sentinel-* headers.
 */
export function isStealthMode(): boolean {
  return (process.env.HONEYPOT_STEALTH ?? "").toLowerCase() === "true";
}

/** Response headers that identify the trap; empty in stealth mode. */
export function trapHeaders(extra?: Record<string, string>): Record<string, string> {
  if (isStealthMode()) return {};
  return {
    "X-Sentinel-Trap": "1",
    ...(extra ?? {}),
  };
}
