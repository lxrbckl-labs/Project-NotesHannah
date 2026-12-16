import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type AppEnv, getAuth, requireSession } from "../../http/auth-context.js";
import { AppError } from "../../http/errors.js";
import type { PushService } from "./service.js";

const smallBody = bodyLimit({
  maxSize: 8 * 1024,
  onError: () => {
    throw new AppError("too_large", "The request body is too large.");
  },
});

async function readBody(c: { req: { json(): Promise<unknown> } }) {
  try {
    return await c.req.json();
  } catch {
    throw new AppError("invalid_input", "The request body must be JSON.", {
      hint: "Send the browser's push subscription as JSON (subscription.toJSON()).",
    });
  }
}

/**
 * Push notification routes. Mount at "/api". All of them need her signed-in browser session: signing a
 * browser up or off is something only that browser does, so an API key is refused even for reading. The
 * origin check on /api/* already covers these POSTs, like every other change.
 */
export function pushRoutes(service: PushService): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.get("/push", requireSession, (c) => c.json(service.status()));

  app.post("/push/subscribe", requireSession, smallBody, async (c) => {
    const body = await readBody(c);
    return c.json(service.subscribe(getAuth(c), body, c.req.header("user-agent")));
  });

  app.post("/push/unsubscribe", requireSession, smallBody, async (c) => {
    return c.json(service.unsubscribe(getAuth(c), await readBody(c)));
  });

  return app;
}
