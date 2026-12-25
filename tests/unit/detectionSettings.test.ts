import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import {
  DEFAULT_DETECTION_SETTINGS,
  floodPerMinute,
  getDetectionSettings,
  isAutoBlockEnabled,
  parseDetectionInput,
  saveDetectionSettings,
} from "@/lib/server/detectionSettings";

const savedEnv = { ...process.env };

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("detection settings", () => {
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
});
