import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { decoyCredentialPost, PHPMYADMIN_LOGIN, WP_LOGIN, type DecoyLogin } from "@/lib/server/decoyLogins";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { loadActivity } from "@/lib/server/ipActivity";

vi.mock("@/lib/server/operator", () => ({ isSentinelOperator: async () => false }));

function post(d: DecoyLogin, ip: string, body: string): Promise<Response> {
  return decoyCredentialPost(
    new NextRequest("http://localhost" + d.publicPath, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": ip },
      body,
    }),
    d,
  );
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("decoy credential posts", () => {
  it("record the attempt under the trap path and title the brute force alert with the public path", async () => {
    const ip = "203.0.113.160";
    for (let i = 0; i < 5; i += 1) await post(WP_LOGIN, ip, `log=admin&pwd=guess${i}`);
    const creds = (await listRecentEvents(50)).filter((e) => e.type === "honeypot.credentials");
    expect(creds).toHaveLength(5);
    for (const e of creds) {
      expect(e.route).toBe("/honeypot/wp-login");
      expect(e.metadata.publicPath).toBe("/wp-login.php");
    }
    const brute = (await listRecentAlerts(50)).filter((a) => a.source === "detection");
    expect(brute).toHaveLength(1);
    expect(brute[0].title).toBe("Brute force against /wp-login.php from 203.0.113.160 (5 attempts in 1 min)");
    expect((await loadActivity(ip)).flags.bruteForce?.route).toBe("/wp-login.php");
  });

  it("count one decoy login as one path for the scanner rule", async () => {
    const ip = "203.0.113.161";
    await post(WP_LOGIN, ip, "log=admin&pwd=x");
    await post(PHPMYADMIN_LOGIN, ip, "pma_username=root&pma_password=x");
    const activity = await loadActivity(ip);
    expect(new Set(activity.recentPaths.map((p) => p.path))).toEqual(new Set(["/honeypot/wp-login", "/honeypot/phpmyadmin"]));
    expect(activity.flags.scanner).toBeUndefined();
  });
});
