// web-push 4 ships no type declarations. Only the parts this server uses (domains/push/sender.ts),
// written from the package's README and src/ (sendNotification, WebPushError).
declare module "web-push" {
  export interface PushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }

  export interface RequestOptions {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    /** Seconds the push service keeps the message while the device is offline. */
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    /** Messages with the same topic replace each other while waiting. URL-safe base64, at most 32 characters. */
    topic?: string;
    /** Socket timeout in milliseconds. */
    timeout?: number;
  }

  export interface SendResult {
    statusCode: number;
    body: string;
    headers: Record<string, string>;
  }

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): Promise<SendResult>;

  /** Thrown when the push service answers with a status other than 2xx. */
  export class WebPushError extends Error {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
    endpoint: string;
  }
}
