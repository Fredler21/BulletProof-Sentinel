import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dumpStore, resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { alertRef } from "@/lib/server/alertStore";
import { applyDetections, recordFlood } from "@/lib/server/detections";
import { listRecentAlerts, listRecentEvents, recordSecurityEvent } from "@/lib/server/events";
import { DAY_MS } from "@/lib/server/flagRules";
import { loadActivity } from "@/lib/server/ipActivity";
import type { SecurityEvent } from "@/lib/types";

const savedEnv = { ...process.env };
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const MIN = 60_000;
const IP = "203.0.113.77";

/** An operator closes the alert, as the alert page does. */
async function resolveAlert(id: string): Promise<void> {
  await alertRef(id).update({ status: "resolved" });
  clearCache();
}

let seq = 0;
function cred(createdAt: number, ip = IP): SecurityEvent {
  seq += 1;
  return {
    id: `evt-${seq}`,
    type: "honeypot.credentials",
    severity: "high",
    ip,
    userAgent: null,
    route: "/wp-login.php",
    message: "Credentials posted to the decoy sign in",
    metadata: {},
    createdAt,
    ownerUid: null,
  };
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

describe("applyDetections", () => {
  it("does nothing for loopback, missing or caller reported addresses", async () => {
    for (const e of [cred(NOW, "127.0.0.1"), { ...cred(NOW), ip: null }, { ...cred(NOW), metadata: { ipSource: "reported" } }]) {
      expect(await applyDetections(e, NOW)).toEqual({ activity: null, suppressEventAlert: false, raised: [] });
    }
    expect(dumpStore().ip_activity ?? 0).toBe(0);
  });
  it("raises the brute force flag on the fifth attempt in ten minutes and alerts once", async () => {
    for (let i = 0; i < 4; i += 1) expect((await applyDetections(cred(NOW + i * 1000), NOW + i * 1000)).raised).toEqual([]);
    const fifth = await applyDetections(cred(NOW + 4000), NOW + 4000);
    expect(fifth.raised).toEqual(["bruteForce"]);
    expect(fifth.suppressEventAlert).toBe(true);
    expect(fifth.activity?.flags.bruteForce).toMatchObject({ count: 5, route: "/wp-login.php" });
    const sixth = await applyDetections(cred(NOW + 5000), NOW + 5000);
    expect(sixth.raised).toEqual([]);
    const alerts = await listRecentAlerts(50);
    const brute = alerts.filter((a) => a.source === "detection");
    expect(brute).toHaveLength(1);
    expect(brute[0].title).toBe("Brute force against /wp-login.php from 203.0.113.77 (6 attempts in 1 min)");
    expect(brute[0].severity).toBe("high");
  });
  it("forgets attempts outside the window", async () => {
    for (let i = 0; i < 4; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    expect((await applyDetections(cred(NOW + 11 * MIN), NOW + 11 * MIN)).raised).toEqual([]);
  });
  it("flags a scanner after three decoy paths in five minutes and a repeat offender after three days", async () => {
    const hit = (route: string, at: number) => ({ ...cred(at), type: "honeypot.trigger" as const, severity: "medium" as const, route });
    await applyDetections(hit("/.env", NOW), NOW);
    await applyDetections(hit("/.git/HEAD", NOW + 1), NOW + 1);
    const third = await applyDetections(hit("/wp-config.php", NOW + 2), NOW + 2);
    expect(third.raised).toEqual(["scanner"]);
    await applyDetections(hit("/.env", NOW + DAY_MS), NOW + DAY_MS);
    const day3 = await applyDetections(hit("/.env", NOW + 2 * DAY_MS), NOW + 2 * DAY_MS);
    expect(day3.activity?.flags.repeat).toEqual({ daysSeen: 3 });
  });
  it("records one detection.flagged event per raised flag", async () => {
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    const flagged = (await listRecentEvents(50)).filter((e) => e.type === "detection.flagged");
    expect(flagged).toHaveLength(1);
    expect(flagged[0].message).toBe("BRUTE FORCE flag raised for 203.0.113.77");
  });
  it("suppresses per attempt alerts once flagged, through recordSecurityEvent", async () => {
    for (let i = 0; i < 6; i += 1) await recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "try", ip: IP, route: "/wp-login.php" });
    const alerts = await listRecentAlerts(50);
    expect(alerts.filter((a) => a.source === "honeypot.credentials")).toHaveLength(4);
    expect(alerts.filter((a) => a.source === "detection")).toHaveLength(1);
  });
  it("counts repeat days from hostile events only, never from sign in successes", async () => {
    const days = [NOW, NOW + DAY_MS, NOW + 2 * DAY_MS];
    const success = (at: number) => ({ ...cred(at), type: "auth.login.success" as const, severity: "low" as const, route: "/api/auth/session" });
    const hit = (at: number) => ({ ...cred(at), type: "honeypot.trigger" as const, severity: "medium" as const, route: "/.env" });
    for (const at of days) {
      const signedIn = await applyDetections(success(at), at);
      expect(signedIn.activity?.flags.repeat).toBeUndefined();
      expect(signedIn.activity?.daysSeen).toEqual([]);
    }
    let last = await applyDetections(hit(days[0]), days[0]);
    for (const at of days.slice(1)) last = await applyDetections(hit(at), at);
    expect(last.activity?.flags.repeat).toEqual({ daysSeen: 3 });
  });
  it("keeps alerting on other event types from a brute forcing address", async () => {
    const post = () => recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "try", ip: IP, route: "/wp-login.php" });
    for (let i = 0; i < 5; i += 1) await post();
    await recordSecurityEvent({ type: "tripwire.triggered", severity: "high", message: "Tripwire x used by a brute forcing address", ip: IP, route: "/tripwire/x" });
    await post();
    const alerts = await listRecentAlerts(50);
    expect(alerts.filter((a) => a.source === "tripwire.triggered")).toHaveLength(1);
    expect(alerts.filter((a) => a.source === "honeypot.credentials")).toHaveLength(4);
    expect(alerts.filter((a) => a.source === "detection")).toHaveLength(1);
  });
  it("sends the brute force webhook only after the alert id is saved on the activity document", async () => {
    process.env.ALERT_WEBHOOK_URL = "https://hook.example/alerts";
    const seen: (string | null)[] = [];
    vi.stubGlobal("fetch", async () => {
      seen.push((await loadActivity(IP)).bruteForceAlertId);
      throw new Error("offline");
    });
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    const brute = (await listRecentAlerts(50)).find((a) => a.source === "detection");
    expect(brute).toBeDefined();
    expect(seen).toEqual([brute?.id]);
  });

  it("escalates the brute force alert to critical when a sign in succeeds within the hour", async () => {
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    await applyDetections({ ...cred(NOW + 30 * MIN), type: "auth.login.success", severity: "low", route: "/api/auth/session" }, NOW + 30 * MIN);
    const alert = (await listRecentAlerts(50)).find((a) => a.source === "detection");
    expect(alert).toMatchObject({ severity: "critical", title: "Brute force followed by a successful sign in from 203.0.113.77" });
  });

  it("does not escalate after the hour has passed", async () => {
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    await applyDetections({ ...cred(NOW + 61 * MIN), type: "auth.login.success", severity: "low" }, NOW + 61 * MIN);
    expect((await listRecentAlerts(50)).find((a) => a.source === "detection")?.severity).toBe("high");
  });

  it("escalates once: a second sign in inside the hour neither retitles nor notifies again", async () => {
    process.env.ALERT_WEBHOOK_URL = "https://hook.example/alerts";
    const posted: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      posted.push(String(init.body));
      return new Response("ok");
    });
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    const success = (at: number) => ({ ...cred(at), type: "auth.login.success" as const, severity: "low" as const });
    await applyDetections(success(NOW + 10 * MIN), NOW + 10 * MIN);
    expect(posted).toHaveLength(2);
    await applyDetections(success(NOW + 20 * MIN), NOW + 20 * MIN);
    expect(posted).toHaveLength(2);
  });

  it("raises a new brute force alert when the stored one was resolved, and never escalates a resolved one", async () => {
    for (let i = 0; i < 5; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    const first = (await listRecentAlerts(50)).find((a) => a.source === "detection");
    expect(first).toBeDefined();
    await resolveAlert(first!.id);

    await applyDetections({ ...cred(NOW + 30 * MIN), type: "auth.login.success", severity: "low" }, NOW + 30 * MIN);
    expect((await listRecentAlerts(50)).find((a) => a.id === first!.id)).toMatchObject({ severity: "high", status: "resolved" });

    const restart = await applyDetections(cred(NOW + 31 * MIN), NOW + 31 * MIN);
    for (let i = 1; i < 5; i += 1) await applyDetections(cred(NOW + 31 * MIN + i), NOW + 31 * MIN + i);
    const detections = (await listRecentAlerts(50)).filter((a) => a.source === "detection");
    expect(detections).toHaveLength(2);
    const second = detections.find((a) => a.id !== first!.id);
    expect(second).toMatchObject({ status: "open", severity: "high" });
    expect((await loadActivity(IP)).bruteForceAlertId).toBe(second!.id);
    expect(detections.find((a) => a.id === first!.id)?.title).toBe("Brute force against /wp-login.php from 203.0.113.77 (5 attempts in 1 min)");
    expect(restart.raised).toEqual([]);
  });

  it("titles an XML-RPC brute force with the public path, not the trap path", async () => {
    const xmlrpc = (at: number) => ({ ...cred(at), route: "/honeypot/xmlrpc", metadata: { publicPath: "/xmlrpc.php" } });
    for (let i = 0; i < 5; i += 1) await applyDetections(xmlrpc(NOW + i), NOW + i);
    const brute = (await listRecentAlerts(50)).find((a) => a.source === "detection");
    expect(brute?.title).toBe("Brute force against /xmlrpc.php from 203.0.113.77 (5 attempts in 1 min)");
  });

  it("counts real sign in failures toward the same window as decoy posts", async () => {
    for (let i = 0; i < 3; i += 1) await applyDetections(cred(NOW + i), NOW + i);
    await applyDetections({ ...cred(NOW + 3), type: "auth.login.failure", severity: "medium", route: "/login" }, NOW + 3);
    const fifth = await applyDetections({ ...cred(NOW + 4), type: "auth.login.failure", severity: "medium", route: "/login" }, NOW + 4);
    expect(fifth.raised).toEqual(["bruteForce"]);
  });
});

describe("recordFlood", () => {
  it("dedupes the flood alert for thirty minutes and keeps the peak", async () => {
    await recordFlood({ ip: IP, count: 200, topPaths: ["/admin"] });
    await recordFlood({ ip: IP, count: 340, topPaths: ["/admin"] });
    const alerts = (await listRecentAlerts(10)).filter((a) => a.source === "detection");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe("HTTP flood on /admin: 340 req/min from 203.0.113.77");
    expect((await loadActivity(IP)).flags.flood?.peakPerMinute).toBe(340);
  });
  it("raises a new flood alert when the stored one was resolved", async () => {
    await recordFlood({ ip: IP, count: 200, topPaths: ["/admin"] });
    const first = (await listRecentAlerts(10)).find((a) => a.source === "detection");
    await resolveAlert(first!.id);
    await recordFlood({ ip: IP, count: 340, topPaths: ["/admin"] });
    const alerts = (await listRecentAlerts(10)).filter((a) => a.source === "detection");
    expect(alerts).toHaveLength(2);
    const second = alerts.find((a) => a.id !== first!.id);
    expect(second?.status).toBe("open");
    expect((await loadActivity(IP)).floodAlertId).toBe(second!.id);
    expect(alerts.find((a) => a.id === first!.id)?.status).toBe("resolved");
  });
  it("suppresses per attempt alerts from a flooding address", async () => {
    await recordFlood({ ip: IP, count: 200, topPaths: ["/wp-login.php"] });
    await recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "try", ip: IP, route: "/wp-login.php" });
    expect((await listRecentAlerts(10)).filter((a) => a.source === "honeypot.credentials")).toHaveLength(0);
  });
});
