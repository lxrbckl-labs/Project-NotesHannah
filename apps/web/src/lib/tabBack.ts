/**
 * How "back" works inside a tab. The shell's tabs (features/tabs/useTabs) register a handler here; useBack
 * asks it first. With no handler (a phone, a demo page) back is the browser's history.
 */
export type TabBackStep =
  /** The tabs went back: nothing more to do. */
  | "done"
  /** This tab has nowhere to go back to: go to the screen's fallback. */
  | "none"
  /** No tabs here: use the browser's history. */
  | "off";

let handler: (() => TabBackStep) | null = null;

export function setTabBack(fn: (() => TabBackStep) | null): void {
  handler = fn;
}

export function tabBack(): TabBackStep {
  return handler ? handler() : "off";
}
