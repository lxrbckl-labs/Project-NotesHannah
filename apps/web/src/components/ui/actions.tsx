import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

/**
 * The one rule for a row that holds a way out and a main action (Alex, 2026-12-15): the way out, a button
 * marked `data-cancel`, sits at the left end whatever order the buttons are written in, and the actions
 * sit at the right end with the main one (Save, Create) last. A dialog's footer and a card's own row of
 * buttons both use it, so Cancel and Save are in the same places everywhere.
 */
export const ACTIONS =
  "flex flex-wrap items-center justify-end gap-2 [&>[data-cancel]]:order-first [&>[data-cancel]]:mr-auto";

/** A row of buttons on a page or in a card, laid out by the rule above. Mark the Cancel button `data-cancel`. */
export function Actions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-actions className={cn(ACTIONS, className)}>
      {children}
    </div>
  );
}
