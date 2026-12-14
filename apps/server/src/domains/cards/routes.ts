import { Hono } from "hono";
import {
  type AppEnv,
  getAuth,
  requireAuth,
  requireSession,
  requireWrite,
} from "../../http/auth-context.js";
import type { ServerDeps } from "../../http/deps.js";
import { AppError } from "../../http/errors.js";
import type { PracticeService } from "../practice/index.js";
import { createCardSets } from "./service.js";

/**
 * Flashcard set routes. Mount at "/api". Reads need any sign-in. Adding cards takes a session or
 * a write key (an agent's cards arrive as drafts); everything else about a set is hers alone.
 */
export function cardSetsRoutes(
  deps: Pick<ServerDeps, "db" | "now">,
  practice: PracticeService,
): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const sets = createCardSets(deps, practice);
  const body = async (c: { req: { json: () => Promise<unknown> } }): Promise<unknown> => {
    try {
      return await c.req.json();
    } catch {
      throw new AppError("invalid_input", "The body is not JSON.", {
        hint: "Send a JSON object with Content-Type: application/json.",
      });
    }
  };
  const id = (c: { req: { param: (name: string) => string | undefined } }, name = "id") =>
    c.req.param(name) ?? "";

  app.get("/card-sets", requireAuth, (c) => c.json(sets.list(getAuth(c))));
  app.post("/card-sets", requireWrite, requireSession, async (c) =>
    c.json({ set: sets.create(getAuth(c), await body(c)) }, 201),
  );
  app.get("/card-sets/:id", requireAuth, (c) => c.json(sets.get(getAuth(c), id(c))));
  app.patch("/card-sets/:id", requireWrite, requireSession, async (c) =>
    c.json({ set: sets.rename(getAuth(c), id(c), await body(c)) }),
  );
  app.delete("/card-sets/:id", requireWrite, requireSession, (c) =>
    c.json(sets.remove(getAuth(c), id(c))),
  );
  app.post("/card-sets/:id/cards", requireWrite, async (c) =>
    c.json(sets.addCards(getAuth(c), id(c), await body(c)), 201),
  );
  app.put("/card-sets/:id/order", requireWrite, requireSession, async (c) =>
    c.json(sets.reorder(getAuth(c), id(c), await body(c))),
  );
  app.post("/card-sets/:id/accept", requireWrite, requireSession, async (c) =>
    c.json(sets.accept(getAuth(c), id(c), await body(c).catch(() => ({})))),
  );
  app.patch("/card-sets/:id/cards/:cardId", requireWrite, requireSession, async (c) =>
    c.json({ card: sets.updateCard(getAuth(c), id(c), id(c, "cardId"), await body(c)) }),
  );
  app.delete("/card-sets/:id/cards/:cardId", requireWrite, requireSession, (c) => {
    sets.removeCard(getAuth(c), id(c), id(c, "cardId"));
    return c.body(null, 204);
  });
  return app;
}
