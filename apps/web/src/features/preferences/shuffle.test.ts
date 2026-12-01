import { describe, expect, test } from "vitest";
import {
  currentPhoto,
  nextShuffle,
  parseShuffleState,
  reconcile,
  type ShuffleState,
  shuffleOrder,
} from "./shuffle";

/** A small seeded random source (mulberry32), so every run sees the same "random" numbers. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

/** Walk `steps` photos from nothing and return what was shown, in order. */
function walk(list: readonly string[], steps: number, random: () => number) {
  let state: ShuffleState | null = null;
  const shown: string[] = [];
  for (let i = 0; i < steps; i++) {
    state = nextShuffle(state, list, random);
    shown.push(currentPhoto(state) as string);
  }
  return shown;
}

describe("shuffleOrder", () => {
  test("every photo exactly once", () => {
    const random = seeded(1);
    for (let n = 0; n < 12; n++) {
      expect(shuffleOrder(ids(n), random).sort()).toEqual(ids(n).sort());
    }
  });

  test("never starts with the photo it is told to avoid", () => {
    // A source that always says 0 keeps the shuffle's first place on the first photo: the rule must move it.
    expect(shuffleOrder(["a", "b", "c"], () => 0, "b")[0]).not.toBe("b");
    const random = seeded(7);
    for (let i = 0; i < 500; i++) {
      expect(shuffleOrder(["a", "b"], random, "a")).toEqual(["b", "a"]);
      expect(shuffleOrder(ids(5), random, "p3")[0]).not.toBe("p3");
    }
  });

  test("one photo, or none, needs no shuffle", () => {
    expect(shuffleOrder(["a"], seeded(2), "a")).toEqual(["a"]);
    expect(shuffleOrder([], seeded(2))).toEqual([]);
  });

  test("is really mixed: each photo leads about as often as any other", () => {
    const random = seeded(3);
    const firsts = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      const first = shuffleOrder(ids(4), random)[0] as string;
      firsts.set(first, (firsts.get(first) ?? 0) + 1);
    }
    for (const id of ids(4)) expect(firsts.get(id)).toBeGreaterThan(850);
  });
});

describe("nextShuffle", () => {
  test("shows every photo once before any comes back", () => {
    const list = ids(7);
    const shown = walk(list, 7 * 6, seeded(11));
    for (let pass = 0; pass < 6; pass++) {
      expect(shown.slice(pass * 7, pass * 7 + 7).sort()).toEqual([...list].sort());
    }
  });

  test("never shows the same photo twice in a row, also across a reshuffle", () => {
    for (const n of [2, 3, 5, 50]) {
      const shown = walk(ids(n), n * 20, seeded(n));
      for (let i = 1; i < shown.length; i++) expect(shown[i]).not.toBe(shown[i - 1]);
    }
  });

  test("with two photos it simply alternates", () => {
    expect(walk(["a", "b"], 6, seeded(5))).toEqual(
      walk(["a", "b"], 1, seeded(5))[0] === "a"
        ? ["a", "b", "a", "b", "a", "b"]
        : ["b", "a", "b", "a", "b", "a"],
    );
  });

  test("one photo stays; none is no state", () => {
    expect(walk(["only"], 3, seeded(1))).toEqual(["only", "only", "only"]);
    expect(nextShuffle({ order: ["x"], index: 0 }, [], seeded(1))).toBeNull();
  });

  test("a photo removed mid-pass is skipped; the rest of the pass is kept", () => {
    const state: ShuffleState = { order: ["a", "b", "c", "d"], index: 1 };
    expect(nextShuffle(state, ["a", "b", "d"], seeded(1))).toEqual({
      order: ["a", "b", "d"],
      index: 2,
    });
    // The one on screen removed: the next one of the pass follows.
    expect(nextShuffle(state, ["a", "c", "d"], seeded(1))).toEqual({
      order: ["a", "c", "d"],
      index: 1,
    });
  });

  test("a photo added mid-pass comes up in this pass, and none already shown comes back early", () => {
    const random = seeded(9);
    let state: ShuffleState | null = { order: ["a", "b", "c", "d"], index: 1 };
    const list = ["a", "b", "c", "d", "e"];
    const rest: string[] = [];
    for (let i = 0; i < 3; i++) {
      state = nextShuffle(state, list, random);
      rest.push(currentPhoto(state) as string);
    }
    expect(rest.sort()).toEqual(["c", "d", "e"]);
  });
});

describe("reconcile and saved states", () => {
  test("nothing changed: the very same state", () => {
    const state: ShuffleState = { order: ["a", "b"], index: 0 };
    expect(reconcile(state, ["b", "a"], seeded(1))).toBe(state);
  });

  test("a saved state is read tolerantly", () => {
    expect(parseShuffleState({ order: ["a"], index: 0 })).toEqual({ order: ["a"], index: 0 });
    expect(parseShuffleState(null)).toBeNull();
    expect(parseShuffleState({ order: [1], index: 0 })).toBeNull();
    expect(parseShuffleState({ order: ["a"], index: 0.5 })).toBeNull();
    // An index past the end (the list was saved longer) is pulled back in, then walked on.
    expect(nextShuffle({ order: ["a", "b"], index: 9 }, ["a", "b"], seeded(1))?.order[0]).toBe("a");
  });
});
