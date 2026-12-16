import { sendNotification, WebPushError } from "web-push";

/** One browser to send to: where, and the two keys that lock the message for it. */
export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * How one send went. "gone" means the push service says the browser no longer takes messages (she turned
 * notifications off in the browser, or uninstalled the app): the subscription can be forgotten.
 */
export type PushSendResult =
  | { status: "sent" }
  | { status: "gone" }
  | { status: "failed"; reason: string };

/** Sends one message. The real one talks to the browser maker's push service; tests pass a fake. */
export type PushSender = (target: PushTarget, payload: string) => Promise<PushSendResult>;

export interface VapidDetails {
  publicKey: string;
  privateKey: string;
  /** An https address that says who is sending. */
  subject: string;
}

/** The real sender, through the web-push library. Never throws: every outcome is a result. */
export function createWebPushSender(vapid: VapidDetails): PushSender {
  return async (target, payload) => {
    try {
      await sendNotification(target, payload, {
        vapidDetails: vapid,
        // An update notice still matters a few days later, when a phone that was off comes back.
        TTL: 4 * 24 * 60 * 60,
        urgency: "normal",
        // If two updates wait for a phone that is off, it gets only the newest one.
        topic: "app-update",
        timeout: 15_000,
      });
      return { status: "sent" };
    } catch (error) {
      if (error instanceof WebPushError) {
        if (error.statusCode === 404 || error.statusCode === 410) return { status: "gone" };
        return { status: "failed", reason: `push service answered ${error.statusCode}` };
      }
      return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
    }
  };
}
