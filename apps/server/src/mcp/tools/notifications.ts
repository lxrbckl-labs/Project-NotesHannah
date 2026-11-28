import { CreateNotificationInput, NOTIFICATION_LIMITS, type Notification } from "@notes/schema";
import { z } from "zod";
import { AppError } from "../../http/errors.js";
import { exampleId } from "../errors.js";
import type { NotificationsToolPort } from "../ports.js";
import { describe, flattenActions, jsonOf } from "../schema.js";
import { defineTool, parseAction, type ToolContext } from "../tool.js";

/** A document page is addressed by its library node: /doc/<node id>, not by the doc_ id. */
const NODE = exampleId("node");

function port(ctx: ToolContext): NotificationsToolPort {
  const p = ctx.backend.notifications;
  if (!p) throw new AppError("internal", "Notifications are not available.");
  return p;
}

const BRANCHES = {
  leave: z.strictObject({ ...CreateNotificationInput.shape }),
  list: z.strictObject({}),
};
type Action = keyof typeof BRANCHES;

const EXAMPLES: Record<Action, Record<string, unknown>> = {
  leave: {
    action: "leave",
    title: "Beta blocker study guide is ready",
    body: "Wrote a 12-block guide from lecture 7.\nPlease check the dose table.",
    link: `/doc/${NODE}`,
  },
  list: { action: "list" },
};

function line(n: Notification): string {
  return `- ${n.id} (${n.dismissedAt ? "closed" : "new"}) "${n.title}" from ${n.from}, left ${n.createdAt}${n.link ? `, opens ${n.link}` : ""}`;
}

/**
 * notifications: leave her a short message about finished work, and read what is on her list.
 * Leaving is a write (a read-only key is refused); closing and clearing are hers alone.
 */
export const notificationsTool = defineTool({
  name: "notifications",
  title: "Leave her a notification",
  description:
    'Leave her a notification: a small card that shows in the corner of her screen until she closes it. Leave ONE short notification when you finish a piece of work she should know about: what was done, where to find it, anything she should check. "title" is one line; "body" is plain text, a few short lines (optional); "link" is a page of the app, such as "/library/nod_..." for an item of the library or "/doc/nod_..." for a document (the node ID of the document, not its doc_ ID) (optional). Do not leave one per file or per step: gather the work into one when it is done. She cannot reply to a notification; use requests for anything that needs her answer. You cannot close or clear notifications; only she does. "list" shows her current notifications (new or closed, who left them, when), so you do not repeat one.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: describe(
    flattenActions(
      "action",
      Object.fromEntries(Object.entries(BRANCHES).map(([k, v]) => [k, jsonOf(v)])),
      '"leave" one notification for her; "list" her current ones.',
    ),
    {
      title: `leave: one line saying what was done, up to ${NOTIFICATION_LIMITS.titleChars} characters.`,
      body: `leave: plain text, a few short lines, up to ${NOTIFICATION_LIMITS.bodyChars} characters (optional).`,
      link: `leave: a page of the app to open, a path starting with one "/", e.g. "/library/nod_..." or "/doc/${NODE}" (optional; never a web address or an /api path).`,
    },
  ),
  parse: (raw) => parseAction("notifications", "action", BRANCHES, EXAMPLES, raw),
  writes: (input) => (input as { action: string }).action === "leave",
  action: (input) => (input as { action: string }).action,
  run(ctx, input) {
    const p = port(ctx);
    const { action, value } = input as unknown as {
      action: Action;
      value: Record<string, unknown>;
    };
    if (action === "leave") {
      const n = p.create(ctx.auth, value);
      return {
        text: ["Left a notification for her:", line(n)].join("\n"),
        structured: { action, notification: n },
      };
    }
    const { items, unread } = p.list(ctx.auth);
    return {
      text: [
        `${items.length} notification(s) on her list, ${unread} new, newest first.`,
        ...items.map(line),
      ].join("\n"),
      structured: { items, unread },
    };
  },
});
