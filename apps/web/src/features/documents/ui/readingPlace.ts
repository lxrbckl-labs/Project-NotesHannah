/**
 * Where she was in each document, kept in this browser, so a reload or coming back from another tab
 * opens the document at the same place.
 *
 * The place is a block and how far through it the top of the view was, not a pixel count: blocks
 * off screen are sized by estimate until drawn (documents.css), so a pixel count lands somewhere
 * else after a reload, and a different window width moves everything too.
 */

export interface ReadingPlace {
  /** The block at the top of the view. */
  blockId: string;
  /** How far through that block the top of the view was, 0 to 1. */
  part: number;
}

interface Kept extends ReadingPlace {
  /** When it was kept, for dropping the oldest. */
  at: number;
}

export const PLACE_KEY = "notes-doc-place";
/** Documents remembered; past this the ones read longest ago are dropped. */
export const PLACES_KEPT = 200;
/** Nearer the top than this is "the top": nothing is kept, and the document opens as usual. */
const TOP_PX = 48;
/** How long the opening scroll keeps aiming at the kept place while the page settles. */
const SETTLE_MS = 1500;

function readAll(): Record<string, Kept> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, Kept>;
    }
  } catch {
    // Blocked storage or a damaged value: start again.
  }
  return {};
}

function writeAll(all: Record<string, Kept>): void {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function readPlace(documentId: string): ReadingPlace | null {
  const kept = readAll()[documentId];
  if (!kept || typeof kept.blockId !== "string" || typeof kept.part !== "number") return null;
  return { blockId: kept.blockId, part: Math.min(1, Math.max(0, kept.part)) };
}

/** Keeps the place, or forgets it when `place` is null (she is back at the top). */
export function writePlace(documentId: string, place: ReadingPlace | null, now = Date.now()): void {
  const all = readAll();
  if (!place) {
    if (!(documentId in all)) return;
    delete all[documentId];
  } else {
    all[documentId] = { ...place, at: now };
    const ids = Object.keys(all);
    if (ids.length > PLACES_KEPT) {
      ids.sort((a, b) => (all[a]?.at ?? 0) - (all[b]?.at ?? 0));
      for (const id of ids.slice(0, ids.length - PLACES_KEPT)) delete all[id];
    }
  }
  writeAll(all);
}

/** The document's own blocks, in order (a block inside another block is not one of them). */
function blocksOf(scroller: HTMLElement): HTMLElement[] {
  const all = Array.from(scroller.querySelectorAll<HTMLElement>("[data-block-id]"));
  return all.filter((el) => !el.parentElement?.closest("[data-block-id]"));
}

/** The place on show now; null at the top of the document. */
export function placeOf(scroller: HTMLElement): ReadingPlace | null {
  if (scroller.scrollTop < TOP_PX) return null;
  const top = scroller.getBoundingClientRect().top;
  const blocks = blocksOf(scroller);
  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom <= top + 1) continue;
    const id = el.dataset.blockId;
    if (!id) continue;
    const part = rect.height > 0 ? (top - rect.top) / rect.height : 0;
    return { blockId: id, part: Math.min(1, Math.max(0, part)) };
  }
  // Past the last block (the references under the page): the end of the document.
  const last = blocks.at(-1)?.dataset.blockId;
  return last ? { blockId: last, part: 1 } : null;
}

/** Puts the place at the top of the view. False when the block is no longer in the document. */
export function showPlace(scroller: HTMLElement, place: ReadingPlace): boolean {
  const el = blocksOf(scroller).find((b) => b.dataset.blockId === place.blockId);
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  const top = scroller.getBoundingClientRect().top;
  scroller.scrollTop += rect.top + rect.height * place.part - top;
  return true;
}

/**
 * Opens the document at the kept place (unless `restore` is false: a link to a block wins), then
 * keeps the place as she scrolls. Returns the cleanup.
 */
export function keepReadingPlace(
  scroller: HTMLElement,
  documentId: string,
  restore: boolean,
): () => void {
  // Anything she does (in the page or a panel beside it) ends the settling at once: the page
  // must never pull back from under her.
  const HERS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Nothing is kept until the opening scroll is over: the scroll to the kept place must not be
  // read back as hers, and the first moment at the top must not forget the place.
  let watching = false;
  // The last place read. Leaving writes this one when the page can no longer be measured.
  let latest: ReadingPlace | null | undefined;

  // Timers, not animation frames: frames stop while the window is hidden, timers only slow down.
  const save = () => {
    timer = undefined;
    if (!watching) return;
    if (scroller.isConnected && scroller.clientHeight > 0) latest = placeOf(scroller);
    if (latest !== undefined) writePlace(documentId, latest);
  };
  const onScroll = () => {
    if (watching && timer === undefined) timer = setTimeout(save, 150);
  };
  const stop = () => {
    clearTimeout(settle);
    watching = true;
    for (const type of HERS) window.removeEventListener(type, stop, true);
  };

  const place = restore ? readPlace(documentId) : null;
  if (place && showPlace(scroller, place)) {
    for (const type of HERS) window.addEventListener(type, stop, { passive: true, capture: true });
    // Blocks draw as they come near and change height, and pictures and sources arrive late: aim
    // again for a moment, until it holds.
    const until = Date.now() + SETTLE_MS;
    const again = () => {
      showPlace(scroller, place);
      if (Date.now() < until) settle = setTimeout(again, 50);
      else stop();
    };
    settle = setTimeout(again, 50);
  } else {
    // A link to a block scrolls on its own a moment later; start keeping once that has begun.
    settle = setTimeout(stop, 400);
  }

  const onHide = () => {
    if (timer !== undefined) clearTimeout(timer);
    save();
  };
  scroller.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pagehide", onHide);
  return () => {
    // Leaving for another tab: keep the last place, which the timer may not have reached yet.
    onHide();
    clearTimeout(settle);
    for (const type of HERS) window.removeEventListener(type, stop, true);
    scroller.removeEventListener("scroll", onScroll);
    window.removeEventListener("pagehide", onHide);
  };
}
