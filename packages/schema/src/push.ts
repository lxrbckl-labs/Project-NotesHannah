import { z } from "zod";

/**
 * Push notifications for updates (docs/push.md). When she turns them on in Settings, her browser gives
 * the app a "subscription": an address at her browser maker's push service, plus two keys that let the
 * server lock the message so only her browser can read it. When the server starts on a newer version of
 * the app, it sends one short message to every subscription it holds, and her device shows it.
 */

export const PUSH_LIMITS = {
  /** Push service addresses are long, but never this long. */
  endpointChars: 2048,
  /** The browser's public key and secret, in URL-safe base64. Real ones are about 87 and 22 characters. */
  keyChars: 256,
  /** A short label for which browser it is, taken from the browser's own description of itself. */
  userAgentChars: 200,
  /** How many browsers one person can have turned on at once. Plenty for her phone, tablet and laptop. */
  perUser: 20,
} as const;

const Base64Url = z
  .string()
  .min(1)
  .max(PUSH_LIMITS.keyChars)
  .regex(/^[A-Za-z0-9_-]+=*$/, "Expected URL-safe base64.");

/** The address the server sends to: always an https address at the browser maker's push service. */
export const PushEndpoint = z
  .url({ protocol: /^https$/, error: "Expected an https address." })
  .max(PUSH_LIMITS.endpointChars);

/**
 * What a browser's PushSubscription turns into with JSON.stringify (subscription.toJSON()). Extra fields
 * such as expirationTime are allowed and ignored, because browsers add them.
 */
export const PushSubscriptionInput = z.object({
  endpoint: PushEndpoint,
  keys: z.object({ p256dh: Base64Url, auth: Base64Url }),
});
export type PushSubscriptionInput = z.input<typeof PushSubscriptionInput>;

export const PushUnsubscribeInput = z.object({ endpoint: PushEndpoint });
export type PushUnsubscribeInput = z.input<typeof PushUnsubscribeInput>;

/** GET /api/push: whether this server can send push messages, and the public key a browser needs to sign up. */
export const PushStatus = z.object({
  available: z.boolean(),
  publicKey: z.string().nullable(),
});
export type PushStatus = z.infer<typeof PushStatus>;

/** What the server sends, and what the app's service worker (apps/web/public/sw.js) shows. */
export const PushPayload = z.object({
  title: z.string(),
  body: z.string(),
  /** A page of the app to open when she taps it. */
  url: z.string(),
});
export type PushPayload = z.infer<typeof PushPayload>;
