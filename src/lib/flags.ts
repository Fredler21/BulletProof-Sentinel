import type { AttackerFlag } from "@/lib/types";
import type { IpFlags } from "@/lib/server/ipActivity";

/** Display order, most urgent first. */
export const FLAG_ORDER: AttackerFlag[] = ["bruteForce", "flood", "scanner", "tor", "repeat", "cloud"];

export const FLAG_LABEL: Record<AttackerFlag, string> = {
  bruteForce: "BRUTE FORCE",
  flood: "FLOOD",
  scanner: "SCANNER",
  tor: "TOR EXIT",
  repeat: "REPEAT OFFENDER",
  cloud: "CLOUD",
};

/** Badge class per flag, defined in globals.css. */
export const FLAG_TINT: Record<AttackerFlag, string> = {
  bruteForce: "badge-critical",
  flood: "badge-high",
  scanner: "badge-medium",
  tor: "badge-accent",
  repeat: "badge-low",
  cloud: "badge-muted",
};

const TIME_BOX_MS = 24 * 60 * 60_000;

/**
 * Flags to show for an IP. Brute force, flood and scanner fade a day after
 * they were last seen; tor, repeat and cloud stay while present.
 */
export function activeFlags(flags: IpFlags | undefined, now: number): AttackerFlag[] {
  if (!flags) return [];
  const live = (lastAt: number) => now - lastAt < TIME_BOX_MS;
  return FLAG_ORDER.filter((f) => {
    switch (f) {
      case "bruteForce":
        return !!flags.bruteForce && live(flags.bruteForce.lastAt);
      case "flood":
        return !!flags.flood && live(flags.flood.lastAt);
      case "scanner":
        return !!flags.scanner && live(flags.scanner.lastAt);
      case "tor":
        return !!flags.tor;
      case "repeat":
        return !!flags.repeat;
      case "cloud":
        return !!flags.cloud;
    }
  });
}
