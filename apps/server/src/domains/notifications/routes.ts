import { NotificationId } from "@notes/schema";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  type AppEnv,
  getAuth,
  requireAuth,
  requireSession,
  requireWrite,
} from "../../http/auth-context.js";
import { AppError } from "../../http/errors.js";
import type { NotificationsService } from "./service.js";

const smallBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: () => {
    throw new AppError("too_large", "The request body is too large.");
  },
});

async function readBody(c: { req: { json(): Promise<unknown> } }) {
  try {
    return await c.req.json();
  } catch {
    throw new AppError("invalid_input", "The request body must be JSON.", {
      hint: "Send a JSON object with the header Content-Type: application/json.",
      example: {
        title: "Your KU clinic notes are ready",
        body: "Check the last row.",
        link: "/library/nod_...",
      },
    });
  }
}

/**
 * Notification routes. Mount at "/api". Reading needs any sign-in; leaving one a session or a write
 * key; closing and clearing her browser session only (an agent cannot close or clear hers).
 * The origin check on /api/* already covers these POSTs, like every other change.
 */
export function notificationsRoutes(service: NotificationsService): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.get("/notifications", requireAuth, (c) => c.json(service.list(getAuth(c))));

  app.post("/notifications", requireWrite, smallBody, async (c) => {
    return c.json({ notification: service.create(getAuth(c), await readBody(c)) }, 201);
  });

  app.post("/notifications/clear", requireSession, (c) => {
    return c.json(service.clearAll(getAuth(c)));
  });

  const nid = (value: string | undefined) => {
    const parsed = NotificationId.safeParse(value);
    if (!parsed.success) {
      throw new AppError("not_found", "No such notification.", {
        hint: "Notification IDs look like ntf_...; list them with GET /api/notifications.",
      });
    }
    return parsed.data;
  };

  app.post("/notifications/:id/dismiss", requireSession, (c) => {
    return c.json({ notification: service.dismiss(getAuth(c), nid(c.req.param("id"))) });
  });

  // Remove one from her list (the X on a notification in the list): "Clear all" for a single one.
  app.post("/notifications/:id/clear", requireSession, (c) => {
    return c.json(service.clear(getAuth(c), nid(c.req.param("id"))));
  });

  return app;
}
