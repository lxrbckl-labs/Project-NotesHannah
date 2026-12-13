import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

/**
 * A drag that starts on text that is not yet an editor.
 *
 * Text becomes an editor where she presses (RichField, ListField). That press is the start of the
 * editor, so the browser's own drag-to-select is cancelled with it, and the first drag across a
 * block used to leave only a caret: the words she meant to highlight were never selected. The
 * press notes where it started; the editor that mounts for it carries the drag on, selecting from
 * the caret to the pointer until the button is let go.
 */

let pending: { x: number; y: number; at: number } | null = null;

/** How long a noted press waits for its editor. */
const PENDING_MS = 1000;

/** A plain left press on text that is about to become an editor. */
export function noteDragStart(event: {
  button: number;
  detail: number;
  shiftKey: boolean;
  clientX: number;
  clientY: number;
}) {
  pending =
    event.button === 0 && event.detail <= 1 && !event.shiftKey
      ? { x: event.clientX, y: event.clientY, at: Date.now() }
      : null;
}

/**
 * In the editor that just mounted for the press: select from the caret to the pointer while the
 * button stays down. Returns a stop (for unmount); does nothing when there is no press to carry.
 */
export function continueDrag(editor: Editor): () => void {
  // Read, not taken: React may mount an editor's effects twice (StrictMode); the press is
  // forgotten when the button comes up.
  const start = pending;
  if (!start || Date.now() - start.at > PENDING_MS || typeof window === "undefined") {
    return () => {};
  }
  const anchor = editor.state.selection.anchor;
  const move = (e: MouseEvent) => {
    if ((e.buttons & 1) === 0 || editor.isDestroyed) {
      up();
      return;
    }
    const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!hit) return;
    const { doc } = editor.state;
    const head = Math.max(1, Math.min(hit.pos, doc.content.size - 1));
    const current = editor.state.selection;
    if (current.anchor === anchor && current.head === head) return;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, anchor, head)));
  };
  const stop = () => {
    window.removeEventListener("mousemove", move, true);
    window.removeEventListener("mouseup", up, true);
  };
  const up = () => {
    if (pending === start) pending = null;
    stop();
  };
  window.addEventListener("mousemove", move, true);
  window.addEventListener("mouseup", up, true);
  return stop;
}

/** For tests: forget a noted press. */
export function clearDragForTests() {
  pending = null;
}
