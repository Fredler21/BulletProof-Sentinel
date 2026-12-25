import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { countEventsSince, recentFloodFlags, recordFlood } from "@/lib/server/detections";
import { recordSecurityEvent } from "@/lib/server/events";
import { getLiveSnapshot } from "@/lib/server/liveSnapshot";

const savedEnv = { ...process.env };

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe("storm counts", () => {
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
});
