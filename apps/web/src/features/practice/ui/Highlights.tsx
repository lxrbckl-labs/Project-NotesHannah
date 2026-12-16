import type { ColorToken } from "@notes/schema";
import { Bold, RemoveFormatting, Strikethrough, Underline } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Divider,
  HighlightPickerView,
  keepCaret,
  MOD,
  SHIFT,
  ToolButton,
} from "../../documents/editor/tools";
import { useHotkey } from "../../hotkeys";
import {
  addMark,
  countMarks,
  DEFAULT_HIGHLIGHT,
  dropMarks,
  HIGHLIGHT_COLORS,
  intersectSpans,
  type Layer,
  loadMarks,
  type MarkKind,
  markState,
  type Piece,
  pruneMarks,
  type QuestionMarks,
  rangeFor,
  regionsIn,
  removeMark,
  type SessionMarks,
  type Span,
  saveMarks,
  selectionSpans,
} from "../lib/highlights";

/**
 * The names the painted marks go by in CSS (`::highlight(pr-hl-yellow)` and so on in practice.css),
 * with the order they stack in: backgrounds at the bottom, then the bold outline, then the lines.
 * Underline and strikethrough on the same words get a layer of their own that draws both lines, so the
 * two show together however a browser combines two highlights' text-decoration.
 */
const PAINT: { name: string; priority: number }[] = [
  ...HIGHLIGHT_COLORS.map((c) => ({ name: `pr-hl-${c}`, priority: 0 })),
  { name: "pr-bold", priority: 1 },
  { name: "pr-underline", priority: 2 },
  { name: "pr-strike", priority: 2 },
  { name: "pr-underline-strike", priority: 3 },
];

function paintName(layer: Layer): string {
  return layer.startsWith("highlight:")
    ? `pr-hl-${layer.slice("highlight:".length)}`
    : `pr-${layer}`;
}

/**
 * True when the browser can paint marks without touching the page (the CSS Custom Highlight API).
 * Where it cannot, the marking bubble does not appear at all.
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

/** Forgets a finished session's marks. */
export function forgetHighlights(sessionId: string) {
  const store = storage();
  if (store) dropMarks(store, sessionId);
}

/** The highlighter colour she used last, remembered on this device: the colour H and the pen use next. */
const COLOR_KEY = "pr-highlight-color";
function loadColor(): ColorToken {
  try {
    const v = localStorage.getItem(COLOR_KEY);
    return (HIGHLIGHT_COLORS as readonly string[]).includes(v ?? "")
      ? (v as ColorToken)
      : DEFAULT_HIGHLIGHT;
  } catch {
    return DEFAULT_HIGHLIGHT;
  }
}

interface Pending {
  pieces: Piece[];
  /** Where the selection starts and ends on screen, for placing the bubble as a study guide does. */
  at: { startLeft: number; startTop: number; endLeft: number; endBottom: number };
}

/**
 * Marking for the question on screen: highlights in the study guide's colours, bold, underline and
 * strikethrough. `rootRef` is the scrolling box the question is in; every element inside it marked
 * `data-hl` can be marked. `questionKey` is null while nothing is shown.
 *
 * Marks are painted with `CSS.highlights`, so React's own elements are never changed. A selection made
 * by dragging inside an option or a matching item does not also pick it.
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
  const [color, setColor] = useState<ColorToken>(loadColor);
  const marks: QuestionMarks | undefined = questionKey ? all[questionKey] : undefined;
  // While she presses a control in the bubble (on a phone the tap can clear the selection first), and
  // while the colour picker is open: the bubble stays.
  const pressing = useRef(false);
  const holding = useRef(false);
  const reread = useRef<() => void>(() => {});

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
    // Kept, so the clean-up removes them from the same registry they were added to.
    const registry = CSS.highlights;
    const layers = new Map<string, Highlight>();
    for (const { name, priority } of PAINT) {
      const h = new Highlight();
      h.priority = priority;
      layers.set(name, h);
      registry.set(name, h);
    }
    let frame = 0;
    const add = (name: string, region: Element, span: Span) => {
      const r = rangeFor(region, span);
      if (r) layers.get(name)?.add(r);
    };
    const paint = () => {
      frame = 0;
      for (const h of layers.values()) h.clear();
      if (!marks) return;
      for (const [key, region] of regionsIn(root)) {
        const here = marks[key];
        if (!here) continue;
        for (const [layer, spans] of Object.entries(here) as [Layer, Span[]][]) {
          for (const span of spans) add(paintName(layer), region, span);
        }
        for (const span of intersectSpans(here.underline ?? [], here.strike ?? [])) {
          add("pr-underline-strike", region, span);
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
      for (const name of layers.keys()) registry.delete(name);
    };
  }, [rootRef, questionKey, supported, marks]);

  // Follow the selection: offer the bubble once she lets go (not while she is still dragging).
  useEffect(() => {
    const root = rootRef.current;
    if (!supported || !root || !questionKey) return;
    let down = false;
    let frame = 0;
    const read = () => {
      frame = 0;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        if (!pressing.current && !holding.current) setPending(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const pieces = selectionSpans(root, range);
      if (!pieces.length) {
        if (!holding.current) setPending(null);
        return;
      }
      // The first and last line of the selection; the box itself where ranges cannot be measured (tests).
      const rects = typeof range.getClientRects === "function" ? range.getClientRects() : null;
      const box = root.getBoundingClientRect();
      const start = rects?.length ? (rects[0] as DOMRect) : box;
      const end = rects?.length ? (rects[rects.length - 1] as DOMRect) : box;
      setPending({
        pieces,
        at: {
          startLeft: start.left,
          startTop: start.top,
          endLeft: rects?.length ? end.right : end.left,
          endBottom: end.bottom,
        },
      });
    };
    const later = () => {
      if (!down && !frame) frame = requestAnimationFrame(read);
    };
    reread.current = later;
    const onDown = () => {
      down = true;
    };
    const onUp = () => {
      down = false;
      later();
      // A press in the bubble is over once its click has run (the click comes right after this).
      window.setTimeout(() => {
        pressing.current = false;
      }, 0);
    };
    document.addEventListener("selectionchange", later);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    // Scrolling moves the words under the bubble: measure again.
    root.addEventListener("scroll", later, true);
    return () => {
      document.removeEventListener("selectionchange", later);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
      root.removeEventListener("scroll", later, true);
      if (frame) cancelAnimationFrame(frame);
      reread.current = () => {};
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

  const state = markState(marks, pending?.pieces ?? []);

  /** Changes the marks under the selection. `letGo` drops the selection, so a new colour shows. */
  const change = useCallback(
    (fn: (q: QuestionMarks | undefined, pieces: Piece[]) => QuestionMarks, letGo: boolean) => {
      pressing.current = false;
      if (!pending || !questionKey) return;
      const pieces = pending.pieces;
      setAll((old) => ({ ...old, [questionKey]: fn(old[questionKey], pieces) }));
      if (letGo) {
        holding.current = false;
        window.getSelection()?.removeAllRanges();
        setPending(null);
      }
    },
    [pending, questionKey],
  );

  /** Bold, underline and strikethrough: on, or off again when the whole selection has it already. */
  const toggle = useCallback(
    (kind: Exclude<MarkKind, "highlight">) =>
      change((q, p) => (state[kind] ? removeMark(q, p, kind) : addMark(q, p, kind)), false),
    [change, state],
  );

  const highlight = useCallback(
    (token: ColorToken | null) => {
      if (token) {
        setColor(token);
        try {
          localStorage.setItem(COLOR_KEY, token);
        } catch {
          // Not remembered; it still applies now.
        }
      }
      change(
        (q, p) => (token ? addMark(q, p, "highlight", token) : removeMark(q, p, "highlight")),
        true,
      );
    },
    [change],
  );

  /** H: highlight in the last colour, or take the highlight off when the selection already has one. */
  const highlightKey = useCallback(
    () => highlight(state.highlight ? null : color),
    [highlight, state.highlight, color],
  );

  const removeAll = useCallback(() => change((q, p) => removeMark(q, p, "all"), true), [change]);

  const clear = useCallback(() => {
    if (!questionKey) return;
    setAll((old) => {
      const { [questionKey]: _gone, ...rest } = old;
      return rest;
    });
  }, [questionKey]);

  useHotkey("practice.highlight", highlightKey, { enabled: supported && !!pending });

  // The study guide's own keys for the marks (Command or Ctrl with B, U, Shift+S, Shift+H), while
  // words in the question are selected. Read before the app's hotkeys, so ⌘B marks the words here
  // instead of going back a page.
  const keys = useRef({ toggle, highlightKey });
  keys.current = { toggle, highlightKey };
  useEffect(() => {
    if (!supported || !pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing) return;
      const k = e.key.toLowerCase();
      const run =
        !e.shiftKey && k === "b"
          ? () => keys.current.toggle("bold")
          : !e.shiftKey && k === "u"
            ? () => keys.current.toggle("underline")
            : e.shiftKey && k === "s"
              ? () => keys.current.toggle("strike")
              : e.shiftKey && k === "h"
                ? () => keys.current.highlightKey()
                : null;
      if (!run) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      run();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [supported, pending]);

  const toolbar =
    supported && pending ? (
      <MarkBubble
        pending={pending}
        state={state}
        onPress={() => {
          pressing.current = true;
        }}
        onToggle={toggle}
        onHighlight={highlight}
        onRemove={removeAll}
        onPickerOpenChange={(open) => {
          holding.current = open;
          if (!open) reread.current();
        }}
      />
    ) : null;

  return { supported, count: countMarks(marks), clear, toolbar };
}

/** Roughly the bubble's width, for centring it over the selection (as the study guide's does). */
const WIDTH = 230;

/**
 * The marking bubble: the study guide's selection bubble (documents/editor/FormatToolbar.tsx,
 * `SelectionBubble`), with the marks that make sense on question text she cannot edit. The same
 * controls (ToolButton, Divider, the highlighter picker), the same box, the same place: above the
 * selection, or below it when there is no room. On a touch screen it goes below the words, since the
 * system's own copy menu opens above.
 */
function MarkBubble({
  pending,
  state,
  onPress,
  onToggle,
  onHighlight,
  onRemove,
  onPickerOpenChange,
}: {
  pending: Pending;
  state: ReturnType<typeof markState>;
  onPress: () => void;
  onToggle: (kind: Exclude<MarkKind, "highlight">) => void;
  onHighlight: (token: ColorToken | null) => void;
  onRemove: () => void;
  onPickerOpenChange: (open: boolean) => void;
}) {
  const { startLeft, startTop, endLeft, endBottom } = pending.at;
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const left = Math.max(
    8,
    Math.min((startLeft + endLeft) / 2 - WIDTH / 2, window.innerWidth - WIDTH - 8),
  );
  const below = endBottom + (touch ? 14 : 8);
  const top = touch
    ? below + 56 > window.innerHeight
      ? Math.max(8, startTop - 60)
      : below
    : startTop - 52 < 8
      ? below
      : startTop - 52;
  return createPortal(
    <div
      role="toolbar"
      aria-label="Mark the selected words"
      data-testid="mark-toolbar"
      // The study guide's bubble, raised above the exam player's own layer.
      className="anim-pop fixed z-(--z-popover) flex items-center gap-0.5 rounded-card border border-border bg-surface p-1 text-text shadow-pop"
      style={{ top, left }}
      onPointerDownCapture={onPress}
      onMouseDown={keepCaret}
    >
      <ToolButton
        label="Bold"
        shortcut={`${MOD}B`}
        active={state.bold}
        onPress={() => onToggle("bold")}
        tooltips={!touch}
        testId="mark-bold"
      >
        <Bold strokeWidth={2.5} />
      </ToolButton>
      <ToolButton
        label="Underline"
        shortcut={`${MOD}U`}
        active={state.underline}
        onPress={() => onToggle("underline")}
        tooltips={!touch}
        testId="mark-underline"
      >
        <Underline />
      </ToolButton>
      <ToolButton
        label="Strikethrough"
        shortcut={`${MOD}${SHIFT}S`}
        active={state.strike}
        onPress={() => onToggle("strike")}
        tooltips={!touch}
        testId="mark-strike"
      >
        <Strikethrough />
      </ToolButton>
      <Divider />
      <HighlightPickerView
        current={state.highlight}
        onPick={onHighlight}
        tooltips={!touch}
        shortcut="H"
        onOpenChange={onPickerOpenChange}
      />
      <Divider />
      <ToolButton
        label="Remove marks"
        active={false}
        disabled={!state.any}
        onPress={onRemove}
        tooltips={!touch}
        testId="mark-remove"
      >
        <RemoveFormatting />
      </ToolButton>
    </div>,
    document.body,
  );
}
