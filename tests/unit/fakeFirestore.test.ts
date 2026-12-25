import { beforeEach, describe, expect, it } from "vitest";
import { fakeDb, resetFakeFirebase } from "@/lib/firebase/fake";

describe("fake firestore additions", () => {
  beforeEach(() => resetFakeFirebase());

  it("getAll returns one snapshot per ref in order, missing docs included", async () => {
    await fakeDb.collection("t").doc("a").set({ n: 1 });
    const snaps = await fakeDb.getAll(fakeDb.collection("t").doc("a"), fakeDb.collection("t").doc("b"));
    expect(snaps.map((s) => s.exists)).toEqual([true, false]);
    expect(snaps[0].data()).toEqual({ n: 1 });
  });

  it("count aggregates a filtered query", async () => {
    for (let i = 0; i < 5; i += 1) await fakeDb.collection("t").doc("d" + i).set({ at: i });
    const agg = await fakeDb.collection("t").where("at", ">=", 2).count().get();
    expect(agg.data().count).toBe(3);
  });
});
