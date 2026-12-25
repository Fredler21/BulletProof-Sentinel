import { beforeEach, describe, expect, it } from "vitest";
import { dumpStore, resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache, invalidate } from "@/lib/server/cache";
import { getFlagsForIps, noteCloudFromGeo } from "@/lib/server/flags";
import { emptyActivity, loadActivity, saveActivity } from "@/lib/server/ipActivity";

const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
});

describe("flag reader", () => {
  it("reads flags for many addresses in one pass and caches them", async () => {
    await saveActivity({ ...emptyActivity("203.0.113.1", NOW), flags: { cloud: { provider: "AWS" } } });
    const m = await getFlagsForIps(["203.0.113.1", "203.0.113.2", "203.0.113.1"], NOW);
    expect(m.get("203.0.113.1")).toEqual(["cloud"]);
    expect(m.get("203.0.113.2")).toEqual([]);
    await saveActivity({ ...emptyActivity("203.0.113.1", NOW), flags: {} });
    expect((await getFlagsForIps(["203.0.113.1"], NOW)).get("203.0.113.1")).toEqual(["cloud"]);
    invalidate("flags:203.0.113.1");
    expect((await getFlagsForIps(["203.0.113.1"], NOW)).get("203.0.113.1")).toEqual([]);
  });
  it("decides the cloud flag once from geo data already fetched", async () => {
    await saveActivity(emptyActivity("203.0.113.3", NOW));
    const geo = new Map([["203.0.113.3", { ip: "203.0.113.3", org: "DigitalOcean, LLC", asn: "AS14061", country: null, countryCode: null, region: null, city: null, lat: null, lon: null, cachedAt: NOW }]]);
    await noteCloudFromGeo(geo, NOW);
    expect((await loadActivity("203.0.113.3")).flags.cloud).toEqual({ provider: "DigitalOcean" });
    await noteCloudFromGeo(new Map([["203.0.113.3", { ...geo.get("203.0.113.3")!, org: "Amazon" }]]), NOW + 1);
    expect((await loadActivity("203.0.113.3")).flags.cloud).toEqual({ provider: "DigitalOcean" });
    await noteCloudFromGeo(new Map([["203.0.113.9", geo.get("203.0.113.3")!]]), NOW);
    expect(dumpStore().ip_activity).toBe(1);
  });
});
