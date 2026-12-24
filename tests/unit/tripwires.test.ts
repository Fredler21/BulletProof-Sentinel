import { beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { resetQuotaGuards } from "@/lib/server/quotaGuard";
import {
  createTripwire,
  deleteTripwire,
  findTripwireByToken,
  generateTripwireToken,
  hashTripwireToken,
  listTripwiresForUser,
  maybeTriggerApiKeyTripwire,
  parseTripwireInput,
  TOKEN_PATTERN,
  triggerTripwire,
  tripwireUrl,
} from "@/lib/server/tripwires";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  resetQuotaGuards();
});

describe("tokens", () => {
  it("generates url tokens that are safe in a path and api keys shaped like embed keys", () => {
    const url = generateTripwireToken("url");
    const key = generateTripwireToken("api-key");
    expect(TOKEN_PATTERN.test(url)).toBe(true);
    expect(TOKEN_PATTERN.test(key)).toBe(true);
    expect(key.startsWith("bps_live_")).toBe(true);
    expect(url).not.toBe(generateTripwireToken("url"));
    expect(tripwireUrl("https://sentinel.example/", url)).toBe(`https://sentinel.example/t/${url}`);
  });

  it("hashes deterministically and never stores the value", async () => {
    const h1 = hashTripwireToken("abc");
    expect(h1).toBe(hashTripwireToken("abc"));
    expect(h1).toHaveLength(64);
    const { tripwire, token } = await createTripwire({ ownerUid: "u1", kind: "url", label: "Backup" });
    expect(tripwire.tokenHash).toBe(hashTripwireToken(token));
    expect(tripwire.tokenPrefix).toBe(token.slice(0, 6));
    expect(JSON.stringify(tripwire)).not.toContain(token);
  });
});

describe("parseTripwireInput", () => {
  it("rejects unknown kinds and empty labels", () => {
    expect(parseTripwireInput({ kind: "sms", label: "x" }).ok).toBe(false);
    expect(parseTripwireInput({ kind: "url", label: "   " }).ok).toBe(false);
    expect(parseTripwireInput(null).ok).toBe(false);
  });

  it("trims and caps the memo", () => {
    const r = parseTripwireInput({ kind: "api-key", label: "  Leaked key ", memo: " call Sam ".padEnd(400, "x") });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.label).toBe("Leaked key");
      expect(r.value.memo.length).toBeLessThanOrEqual(300);
    }
  });
});

describe("lifecycle", () => {
  it("lists per owner, finds by token, and only the owner can delete", async () => {
    const a = await createTripwire({ ownerUid: "u1", kind: "url", label: "A" });
    await createTripwire({ ownerUid: "u2", kind: "url", label: "B" });
    expect((await listTripwiresForUser("u1")).map((t) => t.label)).toEqual(["A"]);
    expect((await findTripwireByToken(a.token))?.id).toBe(a.tripwire.id);
    expect(await findTripwireByToken("not-a-real-token-xxxx")).toBeNull();
    expect(await deleteTripwire(a.tripwire.id, "u2")).toBe(false);
    expect(await deleteTripwire(a.tripwire.id, "u1")).toBe(true);
    expect(await listTripwiresForUser("u1")).toEqual([]);
  });

  it("a hit records a high severity event, raises an alert and bumps the counter", async () => {
    const { tripwire } = await createTripwire({ ownerUid: "u1", kind: "url", label: "Finance backup", memo: "call Sam" });
    const outcome = await triggerTripwire(tripwire, {
      ip: "198.51.100.9",
      userAgent: "curl/8",
      referer: "https://paste.example/x",
      method: "GET",
      via: "url",
    });
    expect(outcome).toBe("recorded");
    const events = await listRecentEvents(10);
    expect(events[0]?.type).toBe("tripwire.triggered");
    expect(events[0]?.severity).toBe("high");
    expect(events[0]?.metadata.tripwireLabel).toBe("Finance backup");
    expect(events[0]?.metadata.referer).toBe("https://paste.example/x");
    const alerts = await listRecentAlerts(5);
    expect(alerts[0]?.source).toBe("tripwire.triggered");
    const again = await listTripwiresForUser("u1");
    expect(again[0]?.hits).toBe(1);
    expect(again[0]?.lastHitAt).not.toBeNull();
  });

  it("api key tripwires fire through the beacon lookup, url ones do not", async () => {
    const key = await createTripwire({ ownerUid: "u1", kind: "api-key", label: "Repo key" });
    const link = await createTripwire({ ownerUid: "u1", kind: "url", label: "Link" });
    const hit = { ip: "198.51.100.10", userAgent: null, referer: null, method: "POST" };
    expect(await maybeTriggerApiKeyTripwire(key.token, hit)).toBe("recorded");
    expect(await maybeTriggerApiKeyTripwire(link.token, hit)).toBe("no-match");
    expect(await maybeTriggerApiKeyTripwire("bps_live_nope", hit)).toBe("no-match");
    expect(await maybeTriggerApiKeyTripwire("has spaces", hit)).toBe("no-match");
  });
});
