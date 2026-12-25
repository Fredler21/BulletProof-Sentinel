import { describe, expect, it } from "vitest";
import { ipCommands, matchCommands, pageCommands } from "@/lib/palette";
import { NAV_GROUPS } from "@/app/dashboard/_nav";

describe("command palette", () => {
  it("offers investigate and block for an ip, block only for responders", () => {
    expect(ipCommands(" 203.0.113.5 ", false).map((c) => c.label)).toEqual(["Investigate 203.0.113.5"]);
    expect(ipCommands("203.0.113.5", true).map((c) => c.label)).toEqual(["Investigate 203.0.113.5", "Block 203.0.113.5"]);
    expect(ipCommands("hello", true)).toEqual([]);
  });
  it("matches fuzzily and ranks word starts first", () => {
    const cmds = pageCommands(NAV_GROUPS);
    expect(matchCommands("lc", cmds)[0].label).toBe("Live console");
    expect(matchCommands("inv", cmds)[0].label).toBe("Investigate");
    expect(matchCommands("zzz", cmds)).toEqual([]);
    expect(matchCommands("", cmds).map((c) => c.label)).toEqual(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label)));
  });
});
