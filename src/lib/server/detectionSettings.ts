import { adminDb } from "@/lib/firebase/admin";
import { cached, invalidate } from "@/lib/server/cache";
import type { DetectionSettings } from "@/lib/types";

/**
 * Operator detection settings live in one document, settings/detections.
 * Reads are cached for 60 seconds and a save clears the cache on this instance.
 */
const COL = "settings";
const DOC = "detections";
const CACHE_KEY = "settings:detections";
const CACHE_TTL_MS = 60_000;

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type DetectionInput = Pick<
  DetectionSettings,
  "bruteForceThreshold" | "bruteForceWindowMin" | "alertDedupeHours" | "autoBlockEnabled" | "autoBlockThreshold"
>;

export const DEFAULT_DETECTION_SETTINGS: DetectionSettings = {
  bruteForceThreshold: 5,
  bruteForceWindowMin: 10,
  alertDedupeHours: 6,
  autoBlockEnabled: null,
  autoBlockThreshold: 8,
  updatedAt: 0,
  updatedBy: null,
};

export const LIMITS = {
  bruteForceThreshold: { min: 3, max: 50 },
  bruteForceWindowMin: { min: 5, max: 60 },
  alertDedupeHours: { min: 1, max: 24 },
  autoBlockThreshold: { min: 3, max: 50 },
} as const;

type NumericField = keyof typeof LIMITS;

function readNumber(
  body: Record<string, unknown>,
  field: NumericField,
): ParseResult<number> {
  const { min, max } = LIMITS[field];
  const raw = body[field];
  if (raw === undefined) return { ok: true, value: DEFAULT_DETECTION_SETTINGS[field] };
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < min || raw > max) {
    return { ok: false, error: `${field} must be a whole number from ${min} to ${max}` };
  }
  return { ok: true, value: raw };
}

export function parseDetectionInput(body: unknown): ParseResult<DetectionInput> {
  const b: Record<string, unknown> =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  const bruteForceThreshold = readNumber(b, "bruteForceThreshold");
  if (!bruteForceThreshold.ok) return bruteForceThreshold;
  const bruteForceWindowMin = readNumber(b, "bruteForceWindowMin");
  if (!bruteForceWindowMin.ok) return bruteForceWindowMin;
  const alertDedupeHours = readNumber(b, "alertDedupeHours");
  if (!alertDedupeHours.ok) return alertDedupeHours;
  const autoBlockThreshold = readNumber(b, "autoBlockThreshold");
  if (!autoBlockThreshold.ok) return autoBlockThreshold;

  let autoBlockEnabled: boolean | null = DEFAULT_DETECTION_SETTINGS.autoBlockEnabled;
  if (b.autoBlockEnabled !== undefined) {
    const v = b.autoBlockEnabled;
    if (v !== true && v !== false && v !== null) {
      return { ok: false, error: "autoBlockEnabled must be true, false or null" };
    }
    autoBlockEnabled = v;
  }

  return {
    ok: true,
    value: {
      bruteForceThreshold: bruteForceThreshold.value,
      bruteForceWindowMin: bruteForceWindowMin.value,
      alertDedupeHours: alertDedupeHours.value,
      autoBlockEnabled,
      autoBlockThreshold: autoBlockThreshold.value,
    },
  };
}

export async function getDetectionSettings(): Promise<DetectionSettings> {
  return cached(CACHE_KEY, CACHE_TTL_MS, async () => {
    const snap = await adminDb.collection(COL).doc(DOC).get();
    if (!snap.exists) return { ...DEFAULT_DETECTION_SETTINGS };
    const d = (snap.data() ?? {}) as Partial<DetectionSettings>;
    const def = DEFAULT_DETECTION_SETTINGS;
    return {
      bruteForceThreshold: d.bruteForceThreshold ?? def.bruteForceThreshold,
      bruteForceWindowMin: d.bruteForceWindowMin ?? def.bruteForceWindowMin,
      alertDedupeHours: d.alertDedupeHours ?? def.alertDedupeHours,
      autoBlockEnabled: d.autoBlockEnabled === undefined ? def.autoBlockEnabled : d.autoBlockEnabled,
      autoBlockThreshold: d.autoBlockThreshold ?? def.autoBlockThreshold,
      updatedAt: d.updatedAt ?? def.updatedAt,
      updatedBy: d.updatedBy ?? def.updatedBy,
    };
  });
}

export async function saveDetectionSettings(
  input: DetectionInput,
  updatedBy: string | null,
): Promise<DetectionSettings> {
  const settings: DetectionSettings = {
    bruteForceThreshold: input.bruteForceThreshold,
    bruteForceWindowMin: input.bruteForceWindowMin,
    alertDedupeHours: input.alertDedupeHours,
    autoBlockEnabled: input.autoBlockEnabled,
    autoBlockThreshold: input.autoBlockThreshold,
    updatedAt: Date.now(),
    updatedBy,
  };
  await adminDb.collection(COL).doc(DOC).set(settings);
  invalidate(CACHE_KEY);
  return settings;
}

/** The saved switch wins; null defers to the AUTO_BLOCK_ENABLED environment variable. */
export function isAutoBlockEnabled(s: DetectionSettings): boolean {
  return s.autoBlockEnabled ?? (process.env.AUTO_BLOCK_ENABLED ?? "").toLowerCase() === "true";
}

/** Requests per minute from one IP before it counts as a flood. */
export function floodPerMinute(): number {
  const n = Number.parseInt(process.env.FLOOD_PER_IP_PER_MIN ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 120;
}
