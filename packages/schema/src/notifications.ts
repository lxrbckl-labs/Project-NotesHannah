import { z } from "zod";
import { Timestamp } from "./common.js";
import { NotificationId } from "./ids.js";

/**
 * Notifications (docs/notifications.md): short messages left for her about something that was done in
 * her account ("Your KU clinic notes are ready"). Whoever looks after the app, or an agent with a write
 * key, leaves them; she only reads, closes and clears them.
 *
 * One has three states for her. New: it shows as a card in the bottom right corner until she closes it
 * herself (it never goes away by itself). Closed (dismissedAt set): gone from the corner, still in the list
 * behind the notifications button. Cleared (by "Clear all"): gone from the list too; never sent again.
 */

export const NOTIFICATION_LIMITS = {
  titleChars: 120,
  bodyChars: 2000,
  linkChars: 500,
  /** What the list returns: the newest this many that she has not cleared. */
  listed: 100,
} as const;

/** A page of the app to open from the notification: a path starting with one "/". Never an outside address. */
export const NotificationLink = z
  .string()
  .trim()
  .max(NOTIFICATION_LIMITS.linkChars)
  .regex(
    /^\/(?!\/)[^\s\\]*$/,
    'A page of the app, such as "/library/nod_...": a path that starts with "/".',
  )
  .refine((v) => !v.startsWith("/api/") && v !== "/login" && v !== "/mcp", {
    message: "Link to a page of the app, not to the API.",
  });

export const Notification = z
  .object({
    id: NotificationId,
    /** One line: what was done. */
    title: z.string(),
    /** The details: plain text, line breaks kept. May be empty. */
    body: z.string(),
    /** A page of the app to open, or null. */
    link: z.string().nullable(),
    /** Who left it: a name to show ("Alex"), or the name of the agent's key. */
    from: z.string(),
    createdAt: Timestamp,
    /** When she closed its card in the corner; null while it is new. */
    dismissedAt: Timestamp.nullable(),
  })
  .meta({ id: "Notification" });
export type Notification = z.infer<typeof Notification>;

export const CreateNotificationInput = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, "Give the notification a title")
    .max(NOTIFICATION_LIMITS.titleChars, `At most ${NOTIFICATION_LIMITS.titleChars} characters.`),
  body: z
    .string()
    .trim()
    .max(NOTIFICATION_LIMITS.bodyChars, `At most ${NOTIFICATION_LIMITS.bodyChars} characters.`)
    .default(""),
  link: NotificationLink.nullable().default(null),
});
export type CreateNotificationInput = z.input<typeof CreateNotificationInput>;

/** GET /api/notifications: what she has not cleared, newest first. */
export const NotificationList = z.object({
  items: z.array(Notification),
  /** How many of them are new (not closed yet): the number on the button. */
  unread: z.number().int().min(0),
});
export type NotificationList = z.infer<typeof NotificationList>;
