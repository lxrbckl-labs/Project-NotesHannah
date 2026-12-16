import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../components/ui/button";
import { useHotkey } from "../../hotkeys";
import {
  addSpan,
  countMarks,
  dropMarks,
  isCovered,
  loadMarks,
  pruneMarks,
  type QuestionMarks,
  rangeFor,
  regionsIn,
  removeSpan,
  type SessionMarks,
  type Span,
  saveMarks,
  selectionSpans,
} from "../lib/highlights";

/** The name the painted highlights go by in CSS: `::highlight(pr-hl)` in practice.css. */
const NAME = "pr-hl";

/**
 * True when the browser can paint highlights without touching the page (the CSS Custom Highlight API).
 * Where it cannot, the highlighter does not appear at all.
 */
export function canHighlight(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof CSS !== "undefined" &&
    "highlights" in CSS &&
    typeof (window as { Highlight?: unknown }).Highlight === "function"
  );
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Forgets a finished session's highlights. */
export function forgetHighlights(sessionId: string) {
  const store = storage();
  if (store) dropMarks(store, sessionId);
}

interface Pending {
  spans: { key: string; span: Span }[];
  /** Everything chosen is already highlighted, so the offer is to remove it. */
  remove: boolean;
  /** Where the end of the selection is on screen. */
  /** The last line of the selection, and the top of its first line. */
  at: { left: number; top: number; bottom: number; firstTop: number };
}

/**
 * The highlighter for the question on screen. `rootRef` is the scrolling box the question is in; every
 * element inside it marked `data-hl` can be highlighted. `questionKey` is null while nothing is shown.
 *
 * Highlights are painted with `CSS.highlights`, so React's own elements are never changed. A selection
 * made by dragging inside an option or a matching item does not also pick it.
 */
export function useHighlights(
  rootRef: RefObject<HTMLElement | null>,
  sessionId: string,
  questionKey: string | null,
) {
  const [supported] = useState(canHighlight);
  const [all, setAll] = useState<SessionMarks>(() => {
    const store = supported ? storage() : null;
    if (!store) return {};
    pruneMarks(store, Date.now());
    return loadMarks(store, sessionId);
  });
  const [pending, setPending] = useState<Pending | null>(null);
  const marks: QuestionMarks | undefined = questionKey ? all[questionKey] : undefined;
  const latest = useRef(marks);
  latest.current = marks;
  // While she is pressing the Highlight button: on a phone the tap can clear the selection first.
  const pressing = useRef(false);

  // Keep the saved copy in step.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const store = supported ? storage() : null;
    if (store) saveMarks(store, sessionId, all, Date.now());
  }, [all, sessionId, supported]);

  // Paint, and paint again whenever the question's elements change (a new part of a case, feedback).
  useEffect(() => {
    const root = rootRef.current;
    if (!supported || !root || !questionKey) return;
    const highlight = new Highlight();
    // Kept, so the clean-up removes it from the same registry it was added to.
    const registry = CSS.highlights;
    registry.set(NAME, highlight);
    let frame = 0;
    const paint = () => {
      frame = 0;
      highlight.clear();
      if (!marks) return;
      for (const [key, region] of regionsIn(root)) {
        for (const span of marks[key] ?? []) {
          const r = rangeFor(region, span);
          if (r) highlight.add(r);
        }
      }
    };
    paint();
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(paint);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      registry.delete(NAME);
    };
  }, [rootRef, questionKey, supported, marks]);

  // Follow the selection: offer the button once she lets go (not while she is still dragging).
  useEffect(() => {
    const root = rootRef.current;
    if (!supported || !root || !questionKey) return;
    let down = false;
    let frame = 0;
    const read = () => {
      frame = 0;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        if (!pressing.current) setPending(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const spans = selectionSpans(root, range);
      if (!spans.length) {
        setPending(null);
        return;
      }
      const now = latest.current ?? {};
      const remove = spans.every(({ key, span }) => isCovered(now[key] ?? [], span));
      // Under the last line of the selection; the box itself where ranges cannot be measured (tests).
      const rects = typeof range.getClientRects === "function" ? range.getClientRects() : null;
      const box = rects?.length ? rects[rects.length - 1] : root.getBoundingClientRect();
      if (!box) return;
      setPending({
        spans,
        remove,
        at: {
          left: box.left + box.width / 2,
          top: box.top,
          bottom: box.bottom,
          firstTop: rects?.length ? (rects[0] as DOMRect).top : box.top,
        },
      });
    };
    const later = () => {
      if (!down && !frame) frame = requestAnimationFrame(read);
    };
    const onDown = () => {
      down = true;
    };
    const onUp = () => {
      down = false;
      later();
    };
    document.addEventListener("selectionchange", later);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    // Scrolling moves the words under the button: measure again.
    root.addEventListener("scroll", later, true);
    return () => {
      document.removeEventListener("selectionchange", later);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
      root.removeEventListener("scroll", later, true);
      if (frame) cancelAnimationFrame(frame);
      setPending(null);
    };
  }, [rootRef, questionKey, supported]);

  // A drag that selects words inside an option (a label) or a matching item (a button) must not also
  // pick it. Only a press that moved and left a selection inside that same control is stopped; plain
  // clicks, taps and double-clicks behave as before.
  useEffect(() => {
    const root = rootRef.current;
    // The box only exists once a question is on screen (not while the session loads).
    if (!supported || !root || !questionKey) return;
    let from: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      from = { x: e.clientX, y: e.clientY };
    };
    const onClick = (e: MouseEvent) => {
      const start = from;
      from = null;
      if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const control = (e.target as Element | null)?.closest?.("label, button");
      if (!control || !root.contains(control)) return;
      if (control.contains(sel.anchorNode) || control.contains(sel.focusNode)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    root.addEventListener("pointerdown", onDown, true);
    root.addEventListener("click", onClick, true);
    return () => {
      root.removeEventListener("pointerdown", onDown, true);
      root.removeEventListener("click", onClick, true);
    };
  }, [rootRef, supported, questionKey]);

  const apply = useCallback(() => {
    pressing.current = false;
    if (!pending || !questionKey) return;
    setAll((old) => {
      const q: QuestionMarks = { ...(old[questionKey] ?? {}) };
      for (const { key, span } of pending.spans) {
        const spans = pending.remove ? removeSpan(q[key] ?? [], span) : addSpan(q[key] ?? [], span);
        if (spans.length) q[key] = spans;
        else delete q[key];
      }
      return { ...old, [questionKey]: q };
    });
    // Let go of the selection, so the new highlight shows in its own colour.
    window.getSelection()?.removeAllRanges();
    setPending(null);
  }, [pending, questionKey]);

  const clear = useCallback(() => {
    if (!questionKey) return;
    setAll((old) => {
      const { [questionKey]: _gone, ...rest } = old;
      return rest;
    });
  }, [questionKey]);

  useHotkey("practice.highlight", apply, { enabled: supported && !!pending });

  const toolbar =
    supported && pending ? (
      <HighlightButton
        pending={pending}
        onPress={() => {
          pressing.current = true;
        }}
        onApply={apply}
      />
    ) : null;

  return { supported, count: countMarks(marks), clear, toolbar };
}

/**
 * The small button that appears under the selected words. It sits below them, so on a phone it does
 * not cover the system's own copy menu, which opens above.
 */
function HighlightButton({
  pending,
  onPress,
  onApply,
}: {
  pending: Pending;
  onPress: () => void;
  onApply: () => void;
}) {
  const width = 180;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, pending.at.left - width / 2));
  // With a mouse: above the selection, so it never covers the line she reads next. On a touch screen
  // the system's own copy menu opens above, so there it goes below the words, with room for the
  // selection handles (above them if there is no room below).
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const below = pending.at.bottom + 14;
  const above = pending.at.firstTop - 44;
  const top = touch
    ? below + 48 > window.innerHeight
      ? Math.max(8, pending.at.top - 56)
      : below
    : above < 8
      ? below
      : above;
  return createPortal(
    <div
      className="fixed z-(--z-popover) flex justify-center"
      style={{ left, top, width }}
      data-testid="highlight-bar"
    >
      <Button
        variant="secondary"
        size="sm"
        className="shadow-card"
        hotkey="practice.highlight"
        data-testid="highlight-apply"
        // Keep the selection: pressing a button would otherwise clear it before the click.
        onPointerDown={(e) => {
          e.preventDefault();
          onPress();
        }}
        onClick={onApply}
      >
        {pending.remove ? "Remove highlight" : "Highlight"}
      </Button>
    </div>,
    document.body,
  );
}
