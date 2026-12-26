import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/failure/route";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { listEventsForIp } from "@/lib/server/events";

const savedEnv = { ...process.env };

function beacon(ip: string, headers: Record<string, string>): Promise<Response> {
  return POST(
    new NextRequest("http://console.example/api/auth/failure", {
      method: "POST",
      headers: { host: "console.example", "x-forwarded-for": ip, ...headers },
      body: "{}",
    }),
  );
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  process.env.TRUST_FORWARDED_FOR = "true";
  delete process.env.VERCEL;
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe("sign in failure beacon", () => {
  it("refuses what a cross site page can send and records nothing", async () => {
    const ip = "203.0.113.180";
    expect((await beacon(ip, {})).status).toBe(415);
    expect((await beacon(ip, { "content-type": "text/plain" })).status).toBe(415);
    expect((await beacon(ip, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await beacon(ip, { "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect(
      (await beacon(ip, { "content-type": "application/json", "sec-fetch-site": "same-site", origin: "https://evil.example" })).status,
    ).toBe(403);
    expect(await listEventsForIp(ip, 10)).toEqual([]);
  });

  it("trusts Sec-Fetch-Site same-origin on its own, behind a proxy that rewrites Host", async () => {
    const ip = "203.0.113.182";
    const res = await beacon(ip, {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      origin: "https://console.public.example",
    });
    expect(res.status).toBe(202);
    expect((await listEventsForIp(ip, 10)).map((e) => e.type)).toEqual(["auth.login.failure"]);
  });

  it("counts a same origin JSON beacon", async () => {
    const ip = "203.0.113.181";
    const res = await beacon(ip, {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      origin: "http://console.example",
    });
    expect(res.status).toBe(202);
    const events = await listEventsForIp(ip, 10);
    expect(events.map((e) => e.type)).toEqual(["auth.login.failure"]);
  });
});
