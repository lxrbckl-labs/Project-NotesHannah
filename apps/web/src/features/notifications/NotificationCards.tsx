import { Bell, X } from "lucide-react";
import { IconButton } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { NotificationText } from "./NotificationList";
import {
  useDismissNotification,
  useNotifications,
  useNotificationsOnReturn,
} from "./useNotifications";

/** More new ones than this are counted in a line under the cards, not stacked up the screen. */
const SHOWN = 3;

/**
 * New notifications, as cards in the bottom right corner (above the tab bar on a phone). A card stays
 * until she closes it with its X: it never goes away by itself. Closed ones remain in the list behind the
 * notifications button.
 */
export function NotificationCards({ phone }: { phone: boolean }) {
  const { fresh } = useNotifications();
  const dismiss = useDismissNotification();
  useNotificationsOnReturn();
  if (fresh.length === 0) return null;
  // Newest at the bottom, nearest the corner.
  const shown = fresh.slice(0, SHOWN).reverse();
  const more = fresh.length - shown.length;
  return (
    <section
      aria-label="New notifications"
      data-testid="notification-cards"
      className={cn(
        "pointer-events-none fixed z-(--z-toast) flex flex-col gap-2 print:hidden",
        phone
          ? "inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
          : "bottom-4 right-4 w-[22rem]",
      )}
    >
      {more > 0 ? (
        <p className="pointer-events-auto self-end rounded-full border border-border bg-surface px-3 py-1 text-caption text-text-muted shadow-card">
          {more} more in notifications
        </p>
      ) : null}
      {shown.map((n) => (
        <article
          key={n.id}
          data-testid="notification-card"
          className="anim-pop pointer-events-auto flex items-start gap-3 rounded-card border border-border bg-surface p-3.5 text-ui shadow-pop"
        >
          <Bell size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <NotificationText notification={n} onOpen={() => dismiss.mutate(n.id)} />
          <IconButton
            label="Close this notification"
            size="sm"
            variant="bare"
            tooltip={false}
            className="-my-1.5 -mr-1.5"
            onClick={() => dismiss.mutate(n.id)}
          >
            <X size={16} />
          </IconButton>
        </article>
      ))}
    </section>
  );
}
