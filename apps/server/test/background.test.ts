import { copyFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BACKGROUND_MAX_PHOTOS,
  BackgroundPhotos,
  idKind,
  PreferencesResponse,
} from "@notes/schema";
import { describe, expect, test } from "vitest";
import { migrate, openDatabase } from "../src/db/client.js";
import { errorCode, makeTestApp, ORIGIN } from "./helpers.js";

const PW = "correct horse battery";
/** The first bytes of a PNG, then filler: enough for the server to recognize the kind. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]);

async function setup() {
  const t = makeTestApp();
  await t.addUser("hannah", PW);
  await t.addUser("bea", PW);
  const hannah = (await t.signIn("hannah", PW)).cookies;
  const bea = (await t.signIn("bea", PW)).cookies;
  const cookie = (c: Record<string, string>) =>
    Object.entries(c)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  const add = (c: Record<string, string>, bytes: Uint8Array) =>
    t.app.request("/api/me/backgrounds", {
      method: "POST",
      headers: { cookie: cookie(c), origin: ORIGIN, "content-type": "application/octet-stream" },
      body: bytes,
    });
  const photos = async (c: Record<string, string>) =>
    BackgroundPhotos.parse((await t.request("/api/me/backgrounds", { cookies: c })).body).photos;
  const get = (c: Record<string, string>, id: string) =>
    t.app.request(`/api/me/backgrounds/${id}`, { headers: { cookie: cookie(c) } });
  return { t, hannah, bea, add, photos, get };
}

describe("her background photos", () => {
  test("none to begin with; an added photo comes back byte for byte, to her only", async () => {
    const { t, hannah, bea, add, photos, get } = await setup();
    expect(await photos(hannah)).toEqual([]);

    const saved = await add(hannah, PNG);
    expect(saved.status).toBe(201);
    const body = (await saved.json()) as { photo: { id: string }; photos: unknown };
    expect(idKind(body.photo.id)).toBe("backgroundPhoto");
    expect(BackgroundPhotos.parse(body).photos.map((p) => p.id)).toEqual([body.photo.id]);

    const got = await get(hannah, body.photo.id);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    // Each photo's address never changes, so a browser may keep it for good, privately.
    expect(got.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);

    // Another account neither lists it nor can fetch or remove it.
    expect(await photos(bea)).toEqual([]);
    expect((await get(bea, body.photo.id)).status).toBe(404);
    const theirs = await t.request(`/api/me/backgrounds/${body.photo.id}`, {
      method: "DELETE",
      cookies: bea,
    });
    expect(theirs.status).toBe(404);
    expect((await photos(hannah)).length).toBe(1);
  });

  test("several photos, oldest first, each of its own kind", async () => {
    const { t, hannah, add, photos, get } = await setup();
    await add(hannah, PNG);
    t.clock.advance(1000);
    await add(hannah, JPEG);
    const list = await photos(hannah);
    expect(list).toHaveLength(2);
    expect(list[0]?.createdAt).toBeLessThan(list[1]?.createdAt ?? 0);
    expect((await get(hannah, list[1]?.id ?? "")).headers.get("content-type")).toBe("image/jpeg");
  });

  test(`keeps at most ${BACKGROUND_MAX_PHOTOS}: one more is refused and nothing is added`, async () => {
    const { hannah, bea, add, photos } = await setup();
    for (let i = 0; i < BACKGROUND_MAX_PHOTOS; i++) {
      expect((await add(hannah, PNG)).status).toBe(201);
    }
    const over = await add(hannah, PNG);
    expect(over.status).toBe(409);
    const error = (await over.json()) as { error: { code: string; message: string } };
    expect(error.error.code).toBe("conflict");
    expect(error.error.message).toContain(String(BACKGROUND_MAX_PHOTOS));
    expect(await photos(hannah)).toHaveLength(BACKGROUND_MAX_PHOTOS);
    // The limit is per account.
    expect((await add(bea, PNG)).status).toBe(201);
  });

  test("removing one keeps the others; removing all goes back to none", async () => {
    const { t, hannah, bea, add, photos, get } = await setup();
    await add(hannah, PNG);
    await add(hannah, JPEG);
    await add(hannah, PNG);
    await add(bea, PNG);
    const [first, second, third] = await photos(hannah);
    const one = await t.request(`/api/me/backgrounds/${second?.id}`, {
      method: "DELETE",
      cookies: hannah,
    });
    expect(one.status).toBe(200);
    expect(BackgroundPhotos.parse(one.body).photos.map((p) => p.id)).toEqual([
      first?.id,
      third?.id,
    ]);
    expect((await get(hannah, second?.id ?? "")).status).toBe(404);
    // Twice is not found.
    const again = await t.request(`/api/me/backgrounds/${second?.id}`, {
      method: "DELETE",
      cookies: hannah,
    });
    expect(again.status).toBe(404);

    const all = await t.request("/api/me/backgrounds", { method: "DELETE", cookies: hannah });
    expect(all.status).toBe(200);
    expect(BackgroundPhotos.parse(all.body).photos).toEqual([]);
    expect(await photos(hannah)).toEqual([]);
    // Hers only.
    expect(await photos(bea)).toHaveLength(1);
  });

  test("refuses something that is not a picture, whatever it says it is", async () => {
    const { hannah, add, photos } = await setup();
    const res = await add(hannah, new TextEncoder().encode("<svg onload=alert(1)>"));
    expect(res.status).toBe(400);
    expect(errorCode(await res.json())).toBe("invalid_input");
    expect(await photos(hannah)).toEqual([]);
  });

  test("needs a sign-in", async () => {
    const { t } = await setup();
    expect((await t.request("/api/me/backgrounds")).status).toBe(401);
    expect((await t.request("/api/me/backgrounds/bgp_01J9Z8Y7X6W5V4T3S2R1Q0P9N8")).status).toBe(
      401,
    );
  });
});

describe("how often the background changes (backgroundInterval)", () => {
  test("five minutes until she picks another; hers only; unknown choices refused", async () => {
    const { t, hannah, bea } = await setup();
    const interval = async (c: Record<string, string>) =>
      PreferencesResponse.parse((await t.request("/api/me/preferences", { cookies: c })).body)
        .preferences.backgroundInterval;
    const patch = (c: Record<string, string>, body: unknown) =>
      t.request("/api/me/preferences", { method: "PATCH", cookies: c, body });

    expect(await interval(hannah)).toBe("5m");
    expect((await patch(hannah, { backgroundInterval: "open" })).status).toBe(200);
    expect(await interval(hannah)).toBe("open");
    expect(await interval(bea)).toBe("5m");
    expect((await patch(hannah, { backgroundInterval: "1h" })).status).toBe(200);
    expect(await interval(hannah)).toBe("1h");
    for (const bad of ["2m", 300, null, ""]) {
      expect((await patch(hannah, { backgroundInterval: bad })).status).toBe(400);
    }
    expect(await interval(hannah)).toBe("1h");
    // The default is not stored: choosing it forgets the choice.
    expect((await patch(hannah, { backgroundInterval: "5m" })).status).toBe(200);
    const row = t.db.prepare("SELECT doc FROM user_preferences").all() as Array<{ doc: string }>;
    expect(row.some((r) => r.doc.includes("backgroundInterval"))).toBe(false);
  });
});

describe("the background photos migration", () => {
  const MIGRATIONS = join(import.meta.dirname, "../src/db/migrations");
  const THIS = "0920_background_photos.sql";
  const dirWith = (pick: (name: string) => boolean) => {
    const dir = mkdtempSync(join(tmpdir(), "notes-mig-"));
    for (const name of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql") && pick(n)))
      copyFileSync(join(MIGRATIONS, name), join(dir, name));
    return dir;
  };

  test("her one picture becomes her first photo, and the old row is left as it was", () => {
    const db = openDatabase(":memory:");
    migrate(
      db,
      dirWith((n) => n < THIS),
    );
    const insertUser = db.prepare(
      "INSERT INTO users (id, username, display_name, created_at) VALUES (?, ?, ?, 1)",
    );
    insertUser.run("usr_1", "hannah", "Hannah");
    insertUser.run("usr_2", "bea", "Bea");
    db.prepare(
      "INSERT INTO user_backgrounds (user_id, mime, bytes, updated_at) VALUES ('usr_1', 'image/png', ?, 1234)",
    ).run(PNG);

    expect(
      migrate(
        db,
        dirWith((n) => n >= THIS),
      ),
    ).toContain(THIS);

    const rows = db
      .prepare("SELECT id, user_id, mime, bytes, created_at FROM background_photos")
      .all() as Array<{
      id: string;
      user_id: string;
      mime: string;
      bytes: Uint8Array;
      created_at: number;
    }>;
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.user_id).toBe("usr_1");
    expect(row?.mime).toBe("image/png");
    expect(row?.created_at).toBe(1234);
    expect(new Uint8Array(row?.bytes ?? [])).toEqual(PNG);
    // A well-formed id, like every other.
    expect(idKind(row?.id ?? "")).toBe("backgroundPhoto");
    // Nothing was taken from the old table.
    expect(db.prepare("SELECT count(*) AS n FROM user_backgrounds").get()).toEqual({ n: 1 });
  });
});
