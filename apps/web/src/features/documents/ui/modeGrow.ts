import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** As long as the app's slow moves (--duration-slow), on the curve for things arriving (--ease-calm). */
const GROW_MS = 320;
const GROW_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * The Read and Edit switch moves between its two widths. Going from Edit to Read the formatting tools go
 * at once and the switch used to jump to its new width; now it opens out from the right, where it already
 * sits, to fill the bar. Going from Read to Edit it draws back to the right and uncovers the tools.
 *
 * It is an animation on top of the finished layout, never the layout itself: the switch is already at its
 * full width underneath, so a browser with no Web Animations, or a person who asked for less motion, just
 * sees the old jump.
 */
export function useModeGrow(formatting: boolean): RefObject<HTMLFieldSetElement | null> {
  const ref = useRef<HTMLFieldSetElement | null>(null);
  const width = useRef<number | null>(null);
  const was = useRef(formatting);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = width.current;
    // A quick second press lands mid-move: drop the move in flight, so the width read here is the real one.
    for (const running of el.getAnimations?.() ?? []) running.cancel();
    const now = el.getBoundingClientRect().width;
    const toolsLeft = was.current && !formatting;
    const toolsCame = !was.current && formatting;
    was.current = formatting;
    width.current = now;
    if (before === null || Math.abs(now - before) < 8) return;
    if (typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: GROW_MS, easing: GROW_EASE };
    // Read the width again once the move is over: the observer below stays quiet while one runs.
    const settle = (move: Animation) => {
      move.onfinish = () => {
        width.current = el.getBoundingClientRect().width;
      };
    };
    if (toolsLeft && now > before) {
      // Held to its old width and kept against the right end, then let out to the new one.
      settle(
        el.animate(
          [
            { maxWidth: `${before}px`, marginLeft: "auto" },
            { maxWidth: `${now}px`, marginLeft: "auto" },
          ],
          timing,
        ),
      );
    } else if (toolsCame && now < before) {
      // The other way: the tools are already in place underneath. Held at its old width, with a negative
      // margin of the same amount so it lies over them without moving them, and it draws back to the right,
      // uncovering them as it goes.
      settle(
        el.animate(
          [
            { minWidth: `${before}px`, marginLeft: `${now - before}px` },
            { minWidth: `${now}px`, marginLeft: "0px" },
          ],
          timing,
        ),
      );
    }
  }, [formatting]);

  // The width to grow from is the one on screen just before the change, so keep it current as the bar
  // resizes (a sidebar opening, the window changing) without a render here.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => {
      if (el.getAnimations?.().length) return;
      width.current = el.getBoundingClientRect().width;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return ref;
}
