import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from "react";

const KEY = "notes-sidebar-terms-height";
/** The section never gets shorter than a few rows of the tree. */
const MIN_PX = 128;
/** Room always left above it for the main links. */
const KEEP_ABOVE_PX = 120;
const KEY_STEP_PX = 24;

function stored(): number | null {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return Number.isFinite(value) && value >= MIN_PX ? value : null;
  } catch {
    return null;
  }
}

/**
 * The sidebar's "Terms and courses" section as a part of its own, with a top edge to drag: its height
 * in pixels once she has sized it (kept on this device), else null, and it takes the room that is left.
 * A double press on the edge gives the height back.
 */
export function useSidebarSplit(section: RefObject<HTMLElement | null>): {
  height: number | null;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  reset: () => void;
} {
  const [height, setHeight] = useState<number | null>(stored);
  const latest = useRef(height);

  const clamp = useCallback(
    (value: number) => {
      const sidebar = section.current?.parentElement;
      const max = sidebar ? Math.max(MIN_PX, sidebar.clientHeight - KEEP_ABOVE_PX) : value;
      return Math.round(Math.min(max, Math.max(MIN_PX, value)));
    },
    [section],
  );
  const apply = useCallback(
    (value: number | null, keep: boolean) => {
      const next = value === null ? null : clamp(value);
      latest.current = next;
      setHeight(next);
      if (!keep) return;
      try {
        if (next === null) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, String(next));
      } catch {
        // Private mode: the height lasts until the page is closed.
      }
    },
    [clamp],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const el = section.current;
    if (event.button !== 0 || !el) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const from = el.getBoundingClientRect().height;
    const start = event.clientY;
    handle.setPointerCapture?.(event.pointerId);
    // The edge is the section's top: dragging up makes the section taller.
    const move = (e: PointerEvent) => apply(from - (e.clientY - start), false);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      apply(latest.current, true);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowUp" ? KEY_STEP_PX : event.key === "ArrowDown" ? -KEY_STEP_PX : 0;
    const el = section.current;
    if (!step || !el) return;
    event.preventDefault();
    apply(el.getBoundingClientRect().height + step, true);
  };

  return { height, onPointerDown, onKeyDown, reset: () => apply(null, true) };
}
