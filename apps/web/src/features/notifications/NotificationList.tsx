import type { Notification } from "@notes/schema";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { formatAgo } from "../../lib/format";
import {
  useClearNotifications,
  useDismissNotification,
  useNotifications,
} from "./useNotifications";

/** The words of one notification: title, details, who left it and when, and its link when it has one. */
export function NotificationText({
  notification: n,
  onOpen,
}: {
  notification: Notification;
  /** She followed its link. */
  onOpen?: (() => void) | undefined;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p className="font-medium text-text [overflow-wrap:anywhere]">{n.title}</p>
      {n.body ? (
        <p className="mt-1 whitespace-pre-line text-text-muted [overflow-wrap:anywhere]">
          {n.body}
        </p>
      ) : null}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-muted">
        <span>
          {n.from} · <time dateTime={n.createdAt}>{formatAgo(n.createdAt)}</time>
        </span>
        {n.link ? (
          <Link
            to={n.link}
            onClick={onOpen}
            className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
          >
            Open <ArrowRight size={13} aria-hidden />
          </Link>
        ) : null}
      </p>
    </div>
  );
}

/**
 * Every notification she has not cleared, newest first, with "Clear all". Shown behind the notifications
 * button and on the Settings page. A new one is marked with a dot; opening its link closes its card.
 */
export function NotificationList({
  onNavigate,
  className,
}: {
  /** She followed a link (the panel closes). */
  onNavigate?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const { items, isLoading, isError } = useNotifications();
  const dismiss = useDismissNotification();
  const clear = useClearNotifications();
  return (
    <div className={cn("flex min-h-0 flex-col", className)} data-testid="notification-list">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-label font-semibold text-text-muted">Notifications</p>
        <Button
          variant="ghost"
          size="sm"
          disabled={items.length === 0 || clear.isPending}
          onClick={() => clear.mutate()}
        >
          Clear all
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="py-6 text-center text-text-muted">
          {isLoading
            ? "Loading…"
            : isError
              ? "Could not load your notifications. Try again in a moment."
              : "Nothing here. When something is done in your account, it is noted here."}
        </p>
      ) : (
        <ul className="-mx-1 min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {items.map((n) => (
            <li key={n.id} className="flex gap-2.5 px-1 py-3" data-testid="notification-row">
              <span
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  n.dismissedAt === null ? "bg-accent" : "bg-transparent",
                )}
                aria-hidden
              />
              {n.dismissedAt === null ? <span className="sr-only">New:</span> : null}
              <NotificationText
                notification={n}
                onOpen={() => {
                  if (n.dismissedAt === null) dismiss.mutate(n.id);
                  onNavigate?.();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
