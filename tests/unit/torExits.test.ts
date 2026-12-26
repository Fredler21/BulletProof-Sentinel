import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { applyDetections } from "@/lib/server/detections";
import { isTorExit, refreshTorExitList } from "@/lib/server/torExits";
import type { SecurityEvent } from "@/lib/types";

const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const IP = "203.0.113.77";

let seq = 0;
function cred(createdAt: number, ip = IP): SecurityEvent {
  seq += 1;
  return {
    id: `tor-evt-${seq}`,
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
});

describe("tor exit list", () => {
  it("stores only valid addresses from the bulk list and answers lookups from it", async () => {
    const fetchImpl = (async () => new Response("185.220.101.47\n# comment\nnot-an-ip\n2001:db8::7\n")) as typeof fetch;
    expect(await refreshTorExitList(fetchImpl)).toBe(2);
    expect(await isTorExit("185.220.101.47")).toBe(true);
    expect(await isTorExit("2001:db8::7")).toBe(true);
    expect(await isTorExit("203.0.113.5")).toBe(false);
  });
  it("keeps the old list when the fetch fails", async () => {
    await refreshTorExitList((async () => new Response("185.220.101.47\n")) as typeof fetch);
    expect(await refreshTorExitList((async () => { throw new Error("down"); }) as typeof fetch)).toBe(1);
    expect(await isTorExit("185.220.101.47")).toBe(true);
  });
  it("flags a tor exit once and rechecks only after a day", async () => {
    await refreshTorExitList((async () => new Response("203.0.113.77\n")) as typeof fetch);
    const first = await applyDetections(cred(NOW), NOW);
    expect(first.raised).toEqual(["tor"]);
    expect(first.activity?.torCheckedAt).toBe(NOW);
    const second = await applyDetections(cred(NOW + 1), NOW + 1);
    expect(second.raised).toEqual([]);
  });
});
