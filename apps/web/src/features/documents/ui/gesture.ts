import { useEffect, useState } from "react";

/**
 * Whether a mouse button or a finger is down on the page, and a way to wait until it is lifted.
 *
 * A block shows its editing tools (a table's row and column buttons, a drug card's empty
 * sections, a comparison's title) when it becomes the active block, on the press itself. Shown at
 * once, they push the text she is pressing on: the press then lands a row up, a drag selects
 * plain page text outside any editor, and the highlighter has nothing to act on. So the tools
 * change only once the press is over (useSettled). With a mouse the press is over at pointerup; on
 * a touch screen the browser sends its mouse events after the finger lifts, so the change waits for
 * the click (or a short while, when no click comes).
 */

let pressed = false;
let installed = false;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;
const waiters = new Set<() => void>();

/** How long a lifted finger waits for its click before the page settles anyway. */
const TOUCH_SETTLE_MS = 450;

function settle() {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = null;
  pressed = false;
  const now = [...waiters];
  waiters.clear();
  for (const fn of now) fn();
}

function install() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  // Capture on the document runs before React's own handlers on the root, so the press is
  // known before any block reacts to it.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary) return;
      if (releaseTimer) clearTimeout(releaseTimer);
      releaseTimer = null;
      pressed = true;
    },
    true,
  );
  const lift = (e: PointerEvent) => {
    if (!e.isPrimary || !pressed) return;
    if (e.type === "pointercancel" || e.pointerType !== "touch") {
      // A mouse's own mousedown has already happened; let this press's handlers finish first.
      releaseTimer = setTimeout(settle, 0);
      return;
    }
    const onClick = () => {
      document.removeEventListener("click", onClick, true);
      releaseTimer = setTimeout(settle, 0);
    };
    document.addEventListener("click", onClick, true);
    releaseTimer = setTimeout(() => {
      document.removeEventListener("click", onClick, true);
      settle();
    }, TOUCH_SETTLE_MS);
  };
  document.addEventListener("pointerup", lift, true);
  document.addEventListener("pointercancel", lift, true);
  // A press that ends outside the window never sends its pointerup here.
  window.addEventListener("blur", settle);
}

/** A button or finger is down on the page right now. */
export function pointerPressed(): boolean {
  install();
  return pressed;
}

/** Run `fn` once the current press is over (at once when there is none). Returns a cancel. */
export function afterPress(fn: () => void): () => void {
  install();
  if (!pressed) {
    fn();
    return () => {};
  }
  waiters.add(fn);
  return () => waiters.delete(fn);
}

/**
 * `value`, except that a change made during a press shows only once the press is over, so
 * what is under the pointer does not move while she presses, drags or taps.
 */
export function useSettled<T>(value: T): T {
  install();
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (Object.is(shown, value)) return;
    return afterPress(() => setShown(value));
  }, [value, shown]);
  // Without a press (keys, or the press already ended) the new value shows on this render.
  return pressed ? shown : value;
}

/** For tests: forget any press in progress. */
export function resetPressForTests() {
  settle();
}
