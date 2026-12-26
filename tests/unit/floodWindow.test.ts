import { describe, expect, it } from "vitest";
import { FloodWindow, type FloodReport } from "@/lib/floodWindow";

const NOW = 1_800_000_000_000;

const w = () => new FloodWindow({ windowMs: 60_000, threshold: 120, maxIps: 3, reportCooldownMs: 5 * 60_000 });

describe("flood window", () => {
  it("reports once when an address passes the threshold inside the window", () => {
    const fw = w();
    let report: FloodReport | null = null;
    for (let i = 0; i < 121; i += 1) report = fw.hit("203.0.113.5", i % 2 ? "/admin" : "/.env", NOW + i * 100) ?? report;
    expect(report).toEqual({ ip: "203.0.113.5", count: 121, topPaths: ["/.env", "/admin"] });
    expect(fw.hit("203.0.113.5", "/admin", NOW + 13_000)).toBeNull();
    const later = NOW + 13_000 + 5 * 60_000 + 1;
    expect(fw.hit("203.0.113.5", "/admin", later)).toBeNull();
    let again: FloodReport | null = null;
    for (let i = 1; i <= 121; i += 1) again = fw.hit("203.0.113.5", "/admin", later + i * 100) ?? again;
    expect(again).toEqual({ ip: "203.0.113.5", count: 121, topPaths: ["/admin"] });
  });

  it("forgets hits that left the window", () => {
    const fw = w();
    for (let i = 0; i < 120; i += 1) fw.hit("203.0.113.5", "/", NOW + i);
    expect(fw.hit("203.0.113.5", "/", NOW + 61_000)).toBeNull();
  });

  it("evicts the least recently seen address past the cap", () => {
    const fw = w();
    fw.hit("a", "/", NOW); fw.hit("b", "/", NOW + 1); fw.hit("c", "/", NOW + 2);
    fw.hit("a", "/", NOW + 3);
    fw.hit("d", "/", NOW + 4);
    expect(fw.size()).toBe(3);
    for (let i = 0; i < 121; i += 1) fw.hit("b", "/", NOW + 10 + i);
    expect(fw.size()).toBe(3);
  });
});
