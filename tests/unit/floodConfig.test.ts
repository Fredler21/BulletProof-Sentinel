import { afterEach, describe, expect, it } from "vitest";
import { floodPerMinute, floodSecret, parseFloodPerMinute } from "@/lib/floodConfig";
import { floodPerMinute as cardFloodPerMinute } from "@/lib/server/detectionSettings";

const savedEnv = { ...process.env };

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("flood configuration", () => {
  it("accepts only a positive whole number of requests per minute", () => {
    expect(parseFloodPerMinute("200")).toBe(200);
    expect(parseFloodPerMinute(" 150 ")).toBe(150);
    for (const bad of [undefined, "", "200abc", "1e3", "0", "-5", "2.5", "abc"]) expect(parseFloodPerMinute(bad)).toBe(120);
  });
  it("gives the middleware and the Detections card the same number", () => {
    for (const raw of ["200abc", "1e3", "300"]) {
      process.env.FLOOD_PER_IP_PER_MIN = raw;
      expect(cardFloodPerMinute()).toBe(floodPerMinute());
    }
    process.env.FLOOD_PER_IP_PER_MIN = "200abc";
    expect(floodPerMinute()).toBe(120);
    process.env.FLOOD_PER_IP_PER_MIN = "1e3";
    expect(floodPerMinute()).toBe(120);
  });
  it("signs with INTERNAL_SECRET and falls back to CRON_SECRET when it is unset or empty", () => {
    process.env.INTERNAL_SECRET = "inner";
    process.env.CRON_SECRET = "cron";
    expect(floodSecret()).toBe("inner");
    process.env.INTERNAL_SECRET = "";
    expect(floodSecret()).toBe("cron");
    delete process.env.INTERNAL_SECRET;
    delete process.env.CRON_SECRET;
    expect(floodSecret()).toBeUndefined();
  });
});
