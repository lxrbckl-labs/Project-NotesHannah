import { CircleAlert, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { describeError } from "../../lib/api";
import { cn } from "../../lib/cn";
import type { Tone } from "../../lib/hues";
import { Caplet, Capsule, PillMark, Tablet } from "../art/pills";
import { Button } from "./button";
import { Tooltip } from "./tooltip";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function LoadingList({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-2.5">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
        <Skeleton key={i} className="h-16" />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
  hue = "accent",
  compact,
  headingLevel = 2,
}: {
  /** An icon in a tinted tile above the title; leave out for a plain empty state. */
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** The colour of the icon tile; the accent by default. */
  hue?: Tone;
  /** Less padding, for empty lists inside a card or panel. */
  compact?: boolean;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <div
      // Frosted: a little of the surface colour with whatever is behind it blurred (the dots, or her own
      // background picture), so the words stay readable. No dotted grid of its own: a second grid over the
      // page's shows as doubled dots.
      className={cn(
        "relative flex flex-col items-center overflow-hidden rounded-panel border border-dashed border-border-strong bg-surface/55 text-center backdrop-blur-md",
        compact ? "p-6" : "p-10",
      )}
    >
      {compact ? null : (
        // A little pill art in two corners, for the roomy empty states only.
        <div aria-hidden className="pointer-events-none absolute inset-0 max-sm:hidden">
          <Capsule hue="teal" className="absolute -left-3 bottom-5 h-6 w-14 -rotate-[30deg]" />
          <Tablet hue="pink" className="absolute right-5 top-4 size-6" />
          <Caplet hue="yellow" className="absolute -right-2 bottom-6 h-5 w-10 rotate-[24deg]" />
        </div>
      )}
      {icon ? (
        <div
          data-hue={hue}
          className="mb-4 flex size-14 items-center justify-center rounded-card bg-tone-soft text-tone-text"
        >
          {icon}
        </div>
      ) : null}
      <Heading className="text-title font-semibold">{title}</Heading>
      {children ? <p className="mt-1.5 max-w-sm text-ui text-text-muted">{children}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/** A spinning ring with a visible label. With reduced motion the ring stands still. */
export function Spinner({ label = "Loading", inline }: { label?: string; inline?: boolean }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 text-text-muted",
        inline ? "inline-flex" : "justify-center py-12",
      )}
    >
      {/* A small capsule turning end over end. */}
      <Capsule fixed hue="teal" className="anim-spin h-3 w-7" />
      <span className="text-ui">{label}</span>
    </div>
  );
}

/** A visually hidden polite live region: say what changed for screen readers. */
export function LiveRegion({ message, testId }: { message: string; testId?: string }) {
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid={testId}>
      {message}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  home,
}: {
  error: unknown;
  onRetry?: () => void;
  /** Also offer "Back to home": for a whole screen that did not load, where there is nothing else to press. */
  home?: boolean;
}) {
  const { message, hint } = describeError(error);
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-panel border border-border bg-surface p-10 text-center"
    >
      <div className="mb-4 flex size-14 items-center justify-center rounded-card bg-danger-soft text-danger">
        <CircleAlert size={26} />
      </div>
      <h2 className="text-title font-semibold">Something did not load</h2>
      <p className="mt-1.5 max-w-sm text-ui text-text-muted">
        {message}
        {hint ? ` ${hint}` : ""}
      </p>
      {onRetry || home ? (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {home ? (
            // The way home is the app's own mark, the blue pill of the header's home button. A plain link,
            // so it loads the app afresh: this screen can show before the app has a router state worth
            // keeping.
            <a
              href="/"
              data-testid="home-button"
              className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-3.5 text-ui font-semibold text-accent-contrast transition-[filter] duration-(--duration-instant) hover:brightness-110 active:brightness-95 xl:min-h-9"
            >
              <PillMark size={18} />
              Home
            </a>
          ) : null}
          {onRetry ? (
            <Button onClick={onRetry}>
              Retry <RotateCw size={16} aria-hidden />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
