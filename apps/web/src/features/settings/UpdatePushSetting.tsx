import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Switch } from "../../components/ui/switch";
import { useToast } from "../../components/ui/toast";
import { api } from "../../lib/api";
import { type PushState, pushState, turnOff, turnOn } from "./updatePush";

export const pushStatusKey = ["push-status"] as const;

const LABEL = "Tell me when the app is updated";

/** What to say under the switch, for each state. */
const WORDS: Record<PushState, string> = {
  on: "On for this device only. You get one message each time a new version goes live.",
  off: "For this device only. You get one message each time a new version goes live.",
  unsupported: "This browser cannot show notifications from the app.",
  install:
    "On iPhone and iPad, add the app to your Home Screen first: tap Share, then Add to Home Screen. Open it from there and turn this on.",
  blocked:
    "Notifications from this app are blocked in this browser. To turn this on, allow them in the browser's settings for this site.",
};

/**
 * Settings, "Notifications": push notifications for updates on this device (docs/push.md). Hidden entirely
 * when the server has no push keys. Each device is its own: the switch shows this browser, not her account.
 */
export function UpdatePushSetting() {
  const status = useQuery({ queryKey: pushStatusKey, queryFn: api.pushStatus, retry: false });
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const available = status.data?.available === true && Boolean(status.data.publicKey);

  useEffect(() => {
    if (!available) return;
    let live = true;
    void pushState().then((s) => {
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, [available]);

  if (!available || state === null) return null;
  const publicKey = status.data?.publicKey ?? "";
  const canSwitch = state === "on" || state === "off";

  async function change(next: boolean) {
    setBusy(true);
    try {
      setState(next ? await turnOn(publicKey) : await turnOff());
    } catch (error) {
      toast.error(error);
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 border-t border-border pt-4" data-testid="update-push">
      <Switch
        label={LABEL}
        description={WORDS[state]}
        checked={state === "on"}
        disabled={busy || !canSwitch}
        onCheckedChange={(next) => void change(next)}
      />
    </div>
  );
}
