import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { noteCloudFromGeo } from "@/lib/server/flags";
import * as activity from "@/lib/server/ipActivity";

vi.mock("@/lib/server/ipActivity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/ipActivity")>()),
  saveCloudFlag: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
});

describe("noteCloudFromGeo failure", () => {
  it("resolves quietly when a write fails", async () => {
    const { emptyActivity } = await vi.importActual<typeof import("@/lib/server/ipActivity")>("@/lib/server/ipActivity");
    const real = await vi.importActual<typeof import("@/lib/server/ipActivity")>("@/lib/server/ipActivity");
    await real.saveActivity(emptyActivity("203.0.113.5", NOW));
    vi.mocked(activity.saveCloudFlag).mockRejectedValueOnce(new Error("down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const geo = new Map([["203.0.113.5", { ip: "203.0.113.5", org: "Amazon", asn: "AS16509", country: null, countryCode: null, region: null, city: null, lat: null, lon: null, cachedAt: NOW }]]);
    await expect(noteCloudFromGeo(geo, NOW)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
