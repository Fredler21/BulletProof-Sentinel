import { describe, expect, it } from "vitest";
import type { MapSource } from "@/lib/liveTypes";
import { bubbleRadius, popupLines, severityColour } from "@/lib/mapTheme";

describe("mapTheme", () => {
  it("sizes bubbles on a square root scale with a cap", () => {
    expect(bubbleRadius(1)).toBe(7);
    expect(bubbleRadius(16)).toBe(16);
    expect(bubbleRadius(1000)).toBe(22);
  });
  it("uses the shift's severity colours", () => {
    expect(severityColour("night", "critical")).toBe("#ff5c7a");
    expect(severityColour("day", "low")).toBe("#0284c7");
  });
  it("builds popup lines as plain text with empty parts dropped", () => {
    const s = { ip: "198.51.100.1", count: 3, worst: "high", lastSeen: 0, lat: 0, lon: 0, city: "<b>x</b>", country: "DE", countryCode: "DE", org: null, flags: ["bruteForce", "tor"] } as MapSource;
    expect(popupLines(s)).toEqual(["198.51.100.1", "<b>x</b>, DE", "BRUTE FORCE · TOR EXIT"]);
  });
});
