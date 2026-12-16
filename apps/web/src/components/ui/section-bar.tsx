import { Search } from "lucide-react";
import { createContext, type KeyboardEvent, type ReactNode, type Ref, use, useState } from "react";
import { createPortal } from "react-dom";

/**
 * One bar for a group of screens: the tabs that switch between them on the left and, on the right,
 * whatever the screen on show needs (a search box, a filter, its main action). The screen says what
 * it needs with `SectionTools`; the bar is where they appear, so every screen's tools sit in the same
 * place and look the same.
 */
/** The bar's rounded track. A page whose bar has no tabs (the calendar's month row) wears it directly. */
export const TRACK =
  "flex flex-wrap items-center gap-1 rounded-card border border-border bg-surface-muted p-1";

interface Scope {
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
}
const SectionScope = createContext<Scope | null>(null);

/** Wraps the bar and the screens under it, so a screen's tools can reach the bar. */
export function SectionBarScope({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <SectionScope value={{ slot, setSlot }}>{children}</SectionScope>;
}

/** The bar itself: `children` are the tabs; the screen's tools follow them at the far end. */
export function SectionBar({
  label,
  className,
  children,
}: {
  /** The accessible name of the tabs, e.g. "Practice sections". */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const scope = use(SectionScope);
  return (
    <div className={`${TRACK} ${className ?? ""}`} data-testid="section-bar">
      <nav aria-label={label} className="min-w-0 max-w-full">
        {children}
      </nav>
      <div
        ref={scope?.setSlot}
        data-testid="section-tools"
        className="ml-auto flex min-w-0 flex-wrap items-center gap-1 empty:hidden"
      />
    </div>
  );
}

export interface SectionSearch {
  value: string;
  onChange: (value: string) => void;
  /** What is searched, as the box says it: "Search exams". */
  label: string;
  /** What the empty box says, when that is longer than its name (default: the label). */
  placeholder?: string;
  /** For a screen with its own test id on the box (default "section-search"). */
  testId?: string;
  /** For a screen whose results answer the arrow and Enter keys from the box. */
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/**
 * What the screen on show puts in the bar: a search box, a filter and its main action, in that order,
 * with a line before the action. Rendered from inside the screen; it appears in the bar above. A
 * screen shown on its own (no bar around it) gets the same tools as a small bar of its own.
 */
export function SectionTools({
  search,
  filter,
  action,
}: {
  search?: SectionSearch | undefined;
  /** A segmented filter without a track of its own (the bar is the track). */
  filter?: ReactNode;
  action?: ReactNode;
}) {
  const scope = use(SectionScope);
  if (!search && !filter && !action) return null;
  const tools = (
    <>
      {search ? (
        <label className="flex min-h-11 items-center gap-1.5 rounded-control bg-surface px-2.5 text-text-muted ring-accent focus-within:text-text focus-within:ring-1 xl:min-h-8">
          <Search size={16} aria-hidden />
          <input
            type="search"
            aria-label={search.label}
            placeholder={search.placeholder ?? search.label}
            data-testid={search.testId ?? "section-search"}
            ref={search.inputRef}
            onKeyDown={search.onKeyDown}
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
            className="w-36 min-w-0 bg-transparent text-ui text-text outline-none! placeholder:text-text-muted sm:w-44"
          />
        </label>
      ) : null}
      {filter}
      {action && (search || filter) ? (
        <span aria-hidden className="-my-1 mx-0.5 w-px self-stretch bg-border-strong" />
      ) : null}
      {action}
    </>
  );
  if (!scope) {
    return (
      <div className="flex justify-end">
        <div className={TRACK}>{tools}</div>
      </div>
    );
  }
  return scope.slot ? createPortal(tools, scope.slot) : null;
}

/**
 * For a filter placed in the bar: drops a segmented control's own track, and the chosen item's shadow,
 * which the scrolling row around it would cut off square at the corners.
 */
export const IN_BAR = "border-0! bg-transparent! p-0! [&_[data-state=on]]:shadow-none!";
/** The same for a row of tab buttons in the bar. */
export const TABS_IN_BAR = "[&_[aria-current=page]]:shadow-none!";
/** A button in the bar is the height of the bar's other controls. */
export const BAR_BUTTON = "min-h-11 xl:min-h-8";
