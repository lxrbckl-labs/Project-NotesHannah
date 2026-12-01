/**
 * The order her background photos are shown in: a shuffled pass over all of them, walked one by one, then a
 * fresh shuffle. No photo comes back until every other one has been shown, and a new pass never starts with
 * the photo the last one ended on, so the same photo is never shown twice in a row.
 *
 * Pure: the random source is passed in (Math.random in the app, a seeded one in tests).
 */

/** Where she is: the pass being walked and the position of the photo on screen in it. */
export interface ShuffleState {
  order: string[];
  index: number;
}

/** A random number in [0, 1), like Math.random. */
export type Random = () => number;

/**
 * All of `ids` in a random order (Fisher-Yates). With two or more, the first is never `notFirst`: when the
 * shuffle puts it there, it trades places with another position picked at random.
 */
export function shuffleOrder(ids: readonly string[], random: Random, notFirst?: string): string[] {
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as string, out[i] as string];
  }
  if (out.length > 1 && notFirst !== undefined && out[0] === notFirst) {
    const j = 1 + Math.floor(random() * (out.length - 1));
    [out[0], out[j]] = [out[j] as string, out[0] as string];
  }
  return out;
}

/** The photo on screen in a state, if any. */
export const currentPhoto = (state: ShuffleState | null): string | undefined =>
  state ? state.order[state.index] : undefined;

/**
 * The state brought up to date with the photos she has now. Photos removed since are dropped; photos added
 * since join the part of the pass not yet shown, at random places, so they come up in this pass. The photos
 * already shown keep their places, so none of them comes back early. When nothing changed, the same state.
 */
export function reconcile(
  state: ShuffleState | null,
  ids: readonly string[],
  random: Random,
): ShuffleState | null {
  if (!state || ids.length === 0) return null;
  const have = new Set(ids);
  const known = new Set(state.order);
  const added = ids.filter((id) => !known.has(id));
  const index = Math.min(Math.max(state.index, -1), state.order.length - 1);
  const shown = state.order.slice(0, index + 1).filter((id) => have.has(id));
  const ahead = state.order.slice(index + 1).filter((id) => have.has(id));
  if (added.length === 0 && shown.length + ahead.length === state.order.length) {
    return index === state.index ? state : { order: state.order, index };
  }
  const rest = added.length > 0 ? shuffleOrder([...ahead, ...added], random) : ahead;
  // The photo on screen may have been the one removed: then the last one still shown stands in for it.
  return { order: [...shown, ...rest], index: shown.length - 1 };
}

/**
 * One step on: the next photo of the pass, or the first of a fresh shuffle when the pass is over (or there
 * was none). Never the photo on screen now, as long as there are two or more. Null when she has none.
 */
export function nextShuffle(
  state: ShuffleState | null,
  ids: readonly string[],
  random: Random,
): ShuffleState | null {
  if (ids.length === 0) return null;
  const now = reconcile(state, ids, random);
  if (now && now.index + 1 < now.order.length) return { order: now.order, index: now.index + 1 };
  return { order: shuffleOrder(ids, random, currentPhoto(now)), index: 0 };
}

/** Read a saved state tolerantly: anything that is not one is no state. */
export function parseShuffleState(value: unknown): ShuffleState | null {
  if (!value || typeof value !== "object") return null;
  const { order, index } = value as { order?: unknown; index?: unknown };
  if (!Array.isArray(order) || !order.every((id) => typeof id === "string")) return null;
  if (typeof index !== "number" || !Number.isInteger(index)) return null;
  return { order: order as string[], index };
}
