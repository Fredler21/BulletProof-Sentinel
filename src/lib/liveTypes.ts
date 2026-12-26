import type { AttackerFlag, SecurityEvent, ThreatSeverity } from "@/lib/types";

/** One row of the live stream, as served by /api/live/feed. */
export interface LiveFeedItem {
  id: string;
  type: SecurityEvent["type"];
  severity: ThreatSeverity;
  ip: string | null;
  route: string | null;
  message: string;
  createdAt: number;
  projectId: string | null;
  projectName: string | null;
  geo: {
    country: string | null;
    countryCode: string | null;
    city: string | null;
    region: string | null;
    org: string | null;
    asn: string | null;
  } | null;
  coords: { lat: number; lon: number } | null;
  flags: AttackerFlag[];
}

export interface LiveFeedResponse {
  items: LiveFeedItem[];
  serverTime: number;
}

export type ThreatLevel = "calm" | "elevated" | "critical";

export interface LiveThreat {
  level: ThreatLevel;
  /** A plain sentence that states the numbers behind the level. */
  reason: string;
}

export interface LiveSource {
  ip: string;
  count: number;
  worst: ThreatSeverity;
  countryCode: string | null;
  lastSeen: number;
  org: string | null;
  flags: AttackerFlag[];
}

export interface MapSource {
  ip: string;
  count: number;
  worst: ThreatSeverity;
  lastSeen: number;
  lat: number;
  lon: number;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  org: string | null;
  flags: AttackerFlag[];
}

export interface StormStatus {
  active: boolean;
  perMinute: number;
  hourAverage: number;
  ips: { ip: string; peakPerMinute: number; path: string | null }[];
}

export interface LiveCountry {
  countryCode: string;
  country: string | null;
  count: number;
}

export interface LiveDecoy {
  id: string;
  name: string;
  path: string;
  hits: number;
  lastHitAt: number | null;
}

/** Everything the live console shows in its tiles and side panels. */
export interface LiveStatsPayload {
  eventsLastHour: number;
  eventsLast24h: number;
  /** True when the 24 hour read hit its 2,000 document ceiling. */
  capped24h: boolean;
  sourcesLastHour: number;
  sourcesLast24h: number;
  credentialAttempts24h: number;
  tripwires24h: number;
  highOrCritical1h: number;
  openAlerts: number;
  blockedIps: number;
  decoysArmed: number;
  /** Sixty one minute buckets covering the last hour, oldest first. */
  perMinute: number[];
  topSources: LiveSource[];
  topCountries: LiveCountry[];
  topDecoys: LiveDecoy[];
  lastEventAt: number | null;
  threat: LiveThreat;
  /** Twenty four hourly buckets, index 23 is the current hour. */
  perHour24: number[];
  topSources24h: LiveSource[];
  mapSources: MapSource[];
  bruteForceFlags24h: number;
  /** Sum of hits over every decoy, not only the top five. */
  honeypotHits: number;
  floodAlerts24h: number;
  storm: StormStatus;
  serverTime: number;
}
