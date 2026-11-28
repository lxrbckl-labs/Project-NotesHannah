import { Bell } from "lucide-react";
import { useState } from "react";
import { IconButton } from "../../components/ui/button";
import { Popover } from "../../components/ui/popover";
import { NotificationList } from "./NotificationList";
import { useNotifications } from "./useNotifications";

/**
 * The bell in the app bar: opens the list of her notifications, with "Clear all". A number on it says how
 * many are new (their cards are still in the corner).
 */
export function NotificationsButton() {
  const { unread } = useNotifications();
  const [open, setOpen] = useState(false);
  const name = unread > 0 ? `Notifications, ${unread} new` : "Notifications";
  return (
    <Popover
      label="Notifications"
      side="bottom"
      align="end"
      open={open}
      onOpenChange={setOpen}
      className="flex max-h-[min(32rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-24px))] max-w-none flex-col"
      trigger={
        <IconButton
          aria-label={name}
          size="sm"
          variant="bare"
          // The hint would sit on top of the open panel.
          tooltip={open ? false : "bottom"}
          data-testid="notifications-button"
          className="relative"
        >
          <Bell size={18} />
          {unread > 0 ? (
            <span
              aria-hidden
              className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[0.625rem] font-semibold leading-none text-accent-contrast"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </IconButton>
      }
    >
      <NotificationList onNavigate={() => setOpen(false)} />
    </Popover>
  );
}
