import { describe, expect, it } from "vitest";
import { activeFlags } from "@/lib/flags";
import { cloudProvider, DAY_MS, distinctRecentPaths, pushDay, pushLoginAttempt, pushRecentPath } from "@/lib/server/flagRules";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

describe("flagRules", () => {
  it("counts distinct decoy paths inside five minutes", () => {
    let p: { path: string; at: number }[] = [];
    p = pushRecentPath(p, "/.env", NOW - 4 * MIN);
    p = pushRecentPath(p, "/.git/HEAD", NOW - 3 * MIN);
    p = pushRecentPath(p, "/.env", NOW - 1 * MIN);
    expect(distinctRecentPaths(p, NOW)).toBe(2);
    expect(distinctRecentPaths(pushRecentPath(p, "/wp-config.php", NOW), NOW)).toBe(3);
    expect(distinctRecentPaths(p, NOW + 6 * MIN)).toBe(0);
  });
  it("caps recent paths at twenty and login attempts at fifty", () => {
    let p: { path: string; at: number }[] = [];
    for (let i = 0; i < 30; i += 1) p = pushRecentPath(p, "/p" + i, NOW);
    expect(p).toHaveLength(20);
    let a: number[] = [];
    for (let i = 0; i < 60; i += 1) a = pushLoginAttempt(a, NOW + i, 10 * MIN);
    expect(a).toHaveLength(50);
    expect(pushLoginAttempt([NOW - 11 * MIN, NOW - 9 * MIN], NOW, 10 * MIN)).toEqual([NOW - 9 * MIN, NOW]);
  });
  it("records distinct UTC days", () => {
    const d1 = pushDay([], Date.UTC(2026, 11, 25, 23, 59));
    const d2 = pushDay(d1, Date.UTC(2026, 11, 26, 0, 1));
    expect(d2).toEqual(["2026-12-25", "2026-12-26"]);
    expect(pushDay(d2, Date.UTC(2026, 11, 26, 12))).toHaveLength(2);
  });
  it("names hosting providers from org or asn text", () => {
    expect(cloudProvider("Amazon Technologies Inc.", "AS16509")).toBe("AWS");
    expect(cloudProvider("Hetzner Online GmbH", null)).toBe("Hetzner");
    expect(cloudProvider("Deutsche Telekom AG", "AS3320")).toBeNull();
    expect(cloudProvider(null, null)).toBeNull();
  });
  it("shows time boxed flags for a day and the others while present", () => {
    const flags = { bruteForce: { since: NOW - 25 * 60 * MIN, count: 5, lastAt: NOW - 25 * 60 * MIN, route: "/wp-login.php" }, scanner: { since: NOW, lastAt: NOW - 60 * MIN, distinctPaths: 3 }, tor: { checkedAt: NOW - 40 * DAY_MS }, cloud: { provider: "AWS" } };
    expect(activeFlags(flags, NOW)).toEqual(["scanner", "tor", "cloud"]);
    expect(activeFlags(undefined, NOW)).toEqual([]);
  });
});
