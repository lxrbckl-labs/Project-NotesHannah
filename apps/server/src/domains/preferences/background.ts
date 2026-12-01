import {
  BACKGROUND_MAX_BYTES,
  BACKGROUND_MAX_PHOTOS,
  type BackgroundMime,
  type BackgroundPhoto,
  newId,
} from "@notes/schema";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type AppEnv, getAuth, requireSession } from "../../http/auth-context.js";
import type { ServerDeps } from "../../http/deps.js";
import { AppError } from "../../http/errors.js";

/** What the bytes really are, by their first bytes: the Content-Type header is not trusted. */
function sniff(bytes: Uint8Array): BackgroundMime | null {
  const at = (i: number) => bytes[i] ?? -1;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "image/png";
  const text = (from: number) =>
    String.fromCharCode(at(from), at(from + 1), at(from + 2), at(from + 3));
  if (text(0) === "RIFF" && text(8) === "WEBP") return "image/webp";
  return null;
}

const limit = bodyLimit({
  maxSize: BACKGROUND_MAX_BYTES,
  onError: () => {
    throw new AppError("too_large", "That photo is too large to keep as a background.", {
      hint: `Send at most ${Math.round(BACKGROUND_MAX_BYTES / 1024 / 1024)} MB. The app shrinks a photo before sending it.`,
    });
  },
});

const notFound = () =>
  new AppError("not_found", "That background photo is not here.", {
    hint: "It may have been removed. Your photos are in Settings, under Background.",
  });

/**
 * Her background photos. Mount at "/api". A browser session only; each photo is served to its owner only.
 * - GET /me/backgrounds: { photos: [{ id, createdAt }] }, oldest first.
 * - POST /me/backgrounds: the body is one photo (JPEG, PNG or WebP). 201 { photo, photos }. At most
 *   BACKGROUND_MAX_PHOTOS: one more is refused with `conflict`.
 * - GET /me/backgrounds/:id: the photo itself, or 404. Its address never changes, so it may be kept for good.
 * - DELETE /me/backgrounds/:id: remove one. { photos }
 * - DELETE /me/backgrounds: remove them all, back to the dotted grid. { photos: [] }
 * How often they change is a preference (`backgroundInterval`, PATCH /me/preferences).
 */
export function backgroundRoutes(deps: Pick<ServerDeps, "db" | "now">): Hono<AppEnv> {
  const { db } = deps;
  const app = new Hono<AppEnv>();
  app.use("/me/backgrounds", requireSession);
  app.use("/me/backgrounds/*", requireSession);

  const list = (userId: string): BackgroundPhoto[] =>
    (
      db
        .prepare(
          "SELECT id, created_at FROM background_photos WHERE user_id = ? ORDER BY created_at, id",
        )
        .all(userId) as Array<{ id: string; created_at: number }>
    ).map((row) => ({ id: row.id, createdAt: row.created_at }));

  app.get("/me/backgrounds", (c) => c.json({ photos: list(getAuth(c).userId) }));

  app.get("/me/backgrounds/:id", (c) => {
    const row = db
      .prepare("SELECT mime, bytes FROM background_photos WHERE id = ? AND user_id = ?")
      .get(c.req.param("id"), getAuth(c).userId) as { mime: string; bytes: Uint8Array } | undefined;
    if (!row) throw notFound();
    // A photo's id is new for every photo and its bytes never change, so a copy never goes stale.
    return new Response(new Uint8Array(row.bytes), {
      headers: {
        "Content-Type": row.mime,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  app.post("/me/backgrounds", limit, async (c) => {
    const userId = getAuth(c).userId;
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const mime = sniff(bytes);
    if (!mime) {
      throw new AppError("invalid_input", "A background must be a JPEG, PNG or WebP picture.", {
        hint: "Send the picture's bytes as the request body.",
      });
    }
    const now = deps.now();
    const photo: BackgroundPhoto = { id: newId("backgroundPhoto", now), createdAt: now };
    // Counted and added in one step, so two at once cannot pass the limit together.
    db.transaction(() => {
      const { n } = db
        .prepare("SELECT count(*) AS n FROM background_photos WHERE user_id = ?")
        .get(userId) as { n: number };
      if (n >= BACKGROUND_MAX_PHOTOS) {
        throw new AppError(
          "conflict",
          `You already have ${BACKGROUND_MAX_PHOTOS} background photos, the most you can keep.`,
          { hint: "Remove one in Settings, under Background, to add another." },
        );
      }
      db.prepare(
        "INSERT INTO background_photos (id, user_id, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(photo.id, userId, mime, bytes, now);
    })();
    return c.json({ photo, photos: list(userId) }, 201);
  });

  app.delete("/me/backgrounds/:id", (c) => {
    const userId = getAuth(c).userId;
    const gone = db
      .prepare("DELETE FROM background_photos WHERE id = ? AND user_id = ?")
      .run(c.req.param("id"), userId);
    if (gone.changes === 0) throw notFound();
    return c.json({ photos: list(userId) });
  });

  app.delete("/me/backgrounds", (c) => {
    const userId = getAuth(c).userId;
    db.prepare("DELETE FROM background_photos WHERE user_id = ?").run(userId);
    return c.json({ photos: list(userId) });
  });

  return app;
}
