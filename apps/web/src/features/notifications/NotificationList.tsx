import type { Notification } from "@notes/schema";
import { ArrowRight, Bell, X } from "lucide-react";
import { Link } from "react-router";
import { Button, IconButton } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { formatAgo } from "../../lib/format";
import {
  useClearNotifications,
  useDismissNotification,
  useNotifications,
  useRemoveNotification,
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
 * Every notification she has not cleared, newest first, each one a card of its own with an X that removes
 * it from the list, and "Clear all" for the lot. Shown behind the notifications button and on the Settings
 * page. A new one has the accent's edge and says "New"; opening its link closes its corner card.
 */
export function NotificationList({
  onNavigate,
  showTitle = true,
  className,
}: {
  /** She followed a link (the panel closes). */
  onNavigate?: (() => void) | undefined;
  /** The word "Notifications" above the list; off where a heading already says it (Settings). */
  showTitle?: boolean | undefined;
  className?: string | undefined;
}) {
  const { items, isLoading, isError } = useNotifications();
  const dismiss = useDismissNotification();
  const remove = useRemoveNotification();
  const clear = useClearNotifications();
  return (
    <div className={cn("flex min-h-0 flex-col", className)} data-testid="notification-list">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-label font-semibold text-text-muted">
          {showTitle ? "Notifications" : items.length > 0 ? `${items.length} kept` : ""}
        </p>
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
        // The padding keeps a card's edge and shadow from being cut by the scrolling box.
        <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1">
          {items.map((n) => {
            const fresh = n.dismissedAt === null;
            return (
              <li
                key={n.id}
                data-testid="notification-row"
                data-new={fresh}
                className={cn(
                  "flex items-start gap-3 rounded-card border bg-bg p-3.5",
                  fresh ? "border-accent/60" : "border-border",
                )}
              >
                <Bell
                  size={18}
                  aria-hidden
                  className={cn("mt-0.5 shrink-0", fresh ? "text-accent" : "text-text-muted")}
                />
                <div className="min-w-0 flex-1">
                  {fresh ? (
                    <p className="mb-1 inline-flex rounded-pill bg-accent px-2 py-0.5 text-caption font-semibold text-accent-contrast">
                      New
                    </p>
                  ) : null}
                  <NotificationText
                    notification={n}
                    onOpen={() => {
                      if (fresh) dismiss.mutate(n.id);
                      onNavigate?.();
                    }}
                  />
                </div>
                <IconButton
                  label="Remove this notification"
                  size="sm"
                  variant="bare"
                  className="-my-1.5 -mr-1.5"
                  data-testid="notification-remove"
                  onClick={() => remove.mutate(n.id)}
                >
                  <X size={16} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
