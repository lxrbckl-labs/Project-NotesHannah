import { NOTIFICATION_TIMEOUT_CHOICES } from "@notes/schema";
import { SegmentedControl } from "../../components/ui/segmented";
import { useNotificationTimeout, useSaveNotificationTimeout } from "../preferences/usePreferences";

const words = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${seconds / 60} min`);

const ITEMS = [
  { value: "never", label: "Never" },
  ...NOTIFICATION_TIMEOUT_CHOICES.map((s) => ({ value: String(s), label: words(s) })),
];

/**
 * Settings, "Notifications": how long a new notification's card stays in the corner. "Never" (the default)
 * keeps it until she closes it. With a time, the card closes by itself after that long on screen; the
 * notification stays in the list either way. Saved on her account, so it follows her to every device.
 */
export function NotificationTimeoutSetting() {
  const current = useNotificationTimeout();
  const save = useSaveNotificationTimeout();
  // A time saved some other way (the API takes any whole number of seconds) is shown as its own choice.
  const items =
    current !== null && !ITEMS.some((i) => i.value === String(current))
      ? [...ITEMS, { value: String(current), label: words(current) }]
      : ITEMS;
  return (
    <div className="mt-5 border-t border-border pt-4" data-testid="notification-timeout">
      <p id="notification-timeout-label" className="text-ui font-medium">
        Close a new one by itself
      </p>
      <p className="mt-0.5 mb-3 text-ui text-text-muted">
        {current === null
          ? "Never: a new notification stays in the corner until you close it."
          : `After ${words(current)} on screen. It stays in this list.`}
      </p>
      <SegmentedControl
        label="Close a new notification by itself"
        value={current === null ? "never" : String(current)}
        onValueChange={(value) => save.mutate(value === "never" ? null : Number(value))}
        items={items}
      />
    </div>
  );
}
