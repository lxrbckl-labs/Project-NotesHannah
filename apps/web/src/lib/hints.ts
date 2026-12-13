import { useSyncExternalStore } from "react";

const KEY = "notes-hints";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * Whether the small hints over buttons (tooltips) show. Off unless she turns them on in Settings:
 * every button has its name for a screen reader either way. Kept on this device.
 */
export function useHints(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setHints(on: boolean) {
  try {
    if (on) window.localStorage.setItem(KEY, "on");
    else window.localStorage.removeItem(KEY);
  } catch {
    // Private mode: nothing to keep.
  }
  for (const listener of listeners) listener();
}
