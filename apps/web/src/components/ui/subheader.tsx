import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

/**
 * The strip under the app's header that belongs to the page on show: it runs the whole width of the
 * page area, stays at the top while the page scrolls under it, and holds that page's one bar (its
 * tabs and tools). The document page's bar is the model, but this one is solid, never see-through, so it
 * reads cleanly over any background.
 *
 * Put it first in the page, outside the page's padded column, so it reaches both edges.
 */
export function Subheader({
  className,
  children,
  ...rest
}: {
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
}) {
  return (
    <div
      data-testid="subheader"
      {...rest}
      className={cn(
        "sticky top-0 z-(--z-sticky) border-b border-border bg-surface p-2 pt-[max(0.5rem,env(safe-area-inset-top))] print:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
