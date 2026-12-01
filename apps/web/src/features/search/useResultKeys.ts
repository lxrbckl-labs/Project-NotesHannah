import { type KeyboardEvent, useRef } from "react";

/**
 * The keys of every search field and its results, as the header search has them: Down from the
 * field goes into the results, Up and Down move between them, Up from the first (or Escape) goes
 * back to the field, and Enter in the field opens the first result. A result is any element
 * marked `data-result` inside the list; other controls in a row are left to Tab.
 */
export function useResultKeys({ enterOpensFirst = true }: { enterOpensFirst?: boolean } = {}) {
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const results = () =>
    Array.from(list.current?.querySelectorAll<HTMLElement>("[data-result]") ?? []);

  function onFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const first = results()[0];
    if (!first) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      first.focus();
    } else if (event.key === "Enter" && enterOpensFirst) {
      event.preventDefault();
      first.click();
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLElement>) {
    const all = results();
    const index = all.indexOf(document.activeElement as HTMLElement);
    if (index === -1) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      all[Math.min(index + 1, all.length - 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index === 0) field.current?.focus();
      else all[index - 1]?.focus();
    } else if (event.key === "Escape") {
      field.current?.focus();
    }
  }

  return { field, list, onFieldKeyDown, onListKeyDown };
}
