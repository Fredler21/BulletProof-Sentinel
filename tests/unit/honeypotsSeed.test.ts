import { beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { listTraps } from "@/lib/server/honeypots";

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
});

describe("default traps", () => {
  it("seed once when two lists race on an empty store", async () => {
    await Promise.all([listTraps(), listTraps()]);
    const traps = await listTraps();
    expect(traps.length).toBe(7);
    expect(new Set(traps.map((t) => t.path)).size).toBe(7);
  });
});
