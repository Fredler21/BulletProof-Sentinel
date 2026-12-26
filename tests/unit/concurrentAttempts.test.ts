import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { getBlockedIp } from "@/lib/server/blocklist";
import { clearCache } from "@/lib/server/cache";
import { recordFlood } from "@/lib/server/detections";
import { listRecentAlerts, listRecentEvents, recordSecurityEvent } from "@/lib/server/events";
import { loadActivity } from "@/lib/server/ipActivity";

const savedEnv = { ...process.env };

function credential(ip: string): Promise<unknown> {
  return recordSecurityEvent({
    type: "honeypot.credentials",
    severity: "high",
    message: "Credential attempt on /wp-login.php: admin / ***",
    ip,
    route: "/honeypot/wp-login",
    metadata: { username: "admin", publicPath: "/wp-login.php", trapPath: "/honeypot/wp-login" },
  });
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe("parallel events from one address", () => {
  it("store all eight parallel attempts and raise exactly one brute force alert and one flag row", async () => {
    const ip = "203.0.113.170";
    await Promise.all(Array.from({ length: 8 }, () => credential(ip)));
    expect((await loadActivity(ip)).loginAttempts).toHaveLength(8);
    const brute = (await listRecentAlerts(50)).filter((a) => a.source === "detection");
    expect(brute).toHaveLength(1);
    expect(brute[0].title).toBe("Brute force against /wp-login.php from 203.0.113.170 (8 attempts in 1 min)");
    expect((await loadActivity(ip)).bruteForceAlertId).toBe(brute[0].id);
    const flagged = (await listRecentEvents(100)).filter((e) => e.type === "detection.flagged");
    expect(flagged).toHaveLength(1);
  });

  it("raise one alert when four parallel attempts follow four sequential ones", async () => {
    const ip = "203.0.113.171";
    for (let i = 0; i < 4; i += 1) await credential(ip);
    await Promise.all(Array.from({ length: 4 }, () => credential(ip)));
    expect((await loadActivity(ip)).loginAttempts).toHaveLength(8);
    expect((await listRecentAlerts(50)).filter((a) => a.source === "detection")).toHaveLength(1);
  });

  it("raise one flood alert for two concurrent flood reports", async () => {
    const ip = "203.0.113.172";
    await Promise.all([
      recordFlood({ ip, count: 150, topPaths: ["/admin"] }),
      recordFlood({ ip, count: 300, topPaths: ["/admin"] }),
    ]);
    const floods = (await listRecentAlerts(50)).filter((a) => a.source === "detection");
    expect(floods).toHaveLength(1);
    expect((await loadActivity(ip)).flags.flood?.peakPerMinute).toBe(300);
  });

  it("counts every parallel sign in failure toward the auto block and blocks once", async () => {
    process.env.AUTO_BLOCK_ENABLED = "true";
    const ip = "203.0.113.173";
    await Promise.all(
      Array.from({ length: 8 }, () =>
        recordSecurityEvent({ type: "auth.login.failure", severity: "medium", message: "Sign in failed", ip, route: "/login" }),
      ),
    );
    const block = await getBlockedIp(ip);
    expect(block?.source).toBe("auto.auth.bruteforce");
    expect((await loadActivity(ip)).authFailCount).toBe(0);
  });
});
