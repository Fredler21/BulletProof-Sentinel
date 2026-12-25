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

  it("runs transactions one at a time, so parallel read, modify, write cycles all land", async () => {
    const ref = fakeDb.collection("t").doc("n");
    await ref.set({ n: 0, tags: [] });
    const bump = (tag: string) =>
      fakeDb.runTransaction(async (tx) => {
        const cur = (await tx.get(ref)).data() as { n: number; tags: string[] };
        cur.tags.push(tag);
        tx.set(ref, { n: cur.n + 1, tags: cur.tags });
        return cur.n + 1;
      });
    const results = await Promise.all(["a", "b", "c", "d"].map(bump));
    expect(results).toEqual([1, 2, 3, 4]);
    expect((await ref.get()).data()).toEqual({ n: 4, tags: ["a", "b", "c", "d"] });
  });

  it("writes nothing when the transaction callback throws, and the next one still runs", async () => {
    const ref = fakeDb.collection("t").doc("x");
    await ref.set({ v: 1, nested: { a: 1 } });
    const failed = fakeDb.runTransaction(async (tx) => {
      const cur = (await tx.get(ref)).data() as { nested: { a: number } };
      cur.nested.a = 99;
      tx.set(ref, { v: 2 });
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    expect((await ref.get()).data()).toEqual({ v: 1, nested: { a: 1 } });
    await fakeDb.runTransaction(async (tx) => {
      tx.update(ref, { v: 3 });
    });
    expect((await ref.get()).data()).toEqual({ v: 3, nested: { a: 1 } });
  });

  it("merges nested maps on set with merge, like Firestore", async () => {
    const ref = fakeDb.collection("t").doc("m");
    await ref.set({ flags: { bruteForce: { count: 5 } }, keep: true });
    await ref.set({ flags: { cloud: { provider: "AWS" } }, checkedAt: 1 }, { merge: true });
    expect((await ref.get()).data()).toEqual({
      flags: { bruteForce: { count: 5 }, cloud: { provider: "AWS" } },
      keep: true,
      checkedAt: 1,
    });
  });

  it("count aggregates a filtered query", async () => {
    for (let i = 0; i < 5; i += 1) await fakeDb.collection("t").doc("d" + i).set({ at: i });
    const agg = await fakeDb.collection("t").where("at", ">=", 2).count().get();
    expect(agg.data().count).toBe(3);
  });
});
