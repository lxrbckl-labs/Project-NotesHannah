import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NOTIFICATION_LIMITS, Notification, NotificationList, newId } from "@notes/schema";
import { describe, expect, it } from "vitest";
import { type CliIo, runAdmin } from "../src/cli/commands.js";
import { migrate, openDatabase } from "../src/db/client.js";
import { createApiKey } from "../src/domains/accounts/keys.js";
import { PasswordHasher } from "../src/domains/accounts/passwords.js";
import { AppError } from "../src/http/errors.js";
import { createServices } from "../src/services.js";
import { composed } from "./composed.support.js";
import { errorCode, makeTestApp, TEST_ARGON2 } from "./helpers.js";
import { realSetup } from "./mcp-harness.js";

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e.code;
    throw e;
  }
  return undefined;
};

describe("the notifications service", () => {
  it("lists newest first and counts the new ones over the whole list", () => {
    const t = composed();
    const n = t.services.notifications;
    const a = n.create(t.bot, { title: "First" });
    t.clock.advance(1000);
    const b = n.create(t.bot, {
      title: "Second",
      body: "  Two lines\nhere  ",
      link: "/library/nod_x",
    });
    expect(Notification.parse(b)).toBeTruthy();
    expect(b).toMatchObject({
      title: "Second",
      body: "Two lines\nhere",
      link: "/library/nod_x",
      dismissedAt: null,
    });
    expect(a.link).toBeNull();
    expect(a.body).toBe("");
    const list = n.list(t.she);
    expect(NotificationList.parse(list)).toBeTruthy();
    expect(list.items.map((x) => x.id)).toEqual([b.id, a.id]);
    expect(list.unread).toBe(2);
    n.dismiss(t.she, a.id);
    expect(n.list(t.she).unread).toBe(1);
  });

  it("returns at most the listed limit, but counts unread across all of them", () => {
    const t = composed();
    const n = t.services.notifications;
    for (let i = 0; i < NOTIFICATION_LIMITS.listed + 5; i++) n.create(t.bot, { title: `N${i}` });
    const list = n.list(t.she);
    expect(list.items).toHaveLength(NOTIFICATION_LIMITS.listed);
    expect(list.items[0]?.title).toBe(`N${NOTIFICATION_LIMITS.listed + 4}`);
    expect(list.unread).toBe(NOTIFICATION_LIMITS.listed + 5);
  });

  it("dismiss sets the time once; a second call changes nothing", () => {
    const t = composed();
    const n = t.services.notifications;
    const made = n.create(t.bot, { title: "Done" });
    t.clock.advance(5000);
    const first = n.dismiss(t.she, made.id);
    expect(first.dismissedAt).not.toBeNull();
    t.clock.advance(5000);
    expect(n.dismiss(t.she, made.id)).toEqual(first);
    expect(n.list(t.she).items[0]?.dismissedAt).toBe(first.dismissedAt);
  });

  it("removing one hides only that one, counts it out of the new ones, and deletes nothing", () => {
    const t = composed();
    const n = t.services.notifications;
    const a = n.create(t.bot, { title: "A" });
    const b = n.create(t.bot, { title: "B" });
    expect(n.clear(t.she, a.id)).toEqual({ cleared: 1 });
    const left = n.list(t.she);
    expect(left.items.map((x) => x.id)).toEqual([b.id]);
    expect(left.unread).toBe(1);
    // Gone for her: a second remove, and closing it, both say there is no such notification.
    expect(code(() => n.clear(t.she, a.id))).toBe("not_found");
    expect(code(() => n.dismiss(t.she, a.id))).toBe("not_found");
    // Another person cannot remove hers.
    expect(code(() => n.clear(t.bobUser, b.id))).toBe("not_found");
    expect((t.db.prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n).toBe(
      2,
    );
  });

  it("clear all hides every one, marks them closed, and deletes nothing", () => {
    const t = composed();
    const n = t.services.notifications;
    const a = n.create(t.bot, { title: "A" });
    n.create(t.bot, { title: "B" });
    t.clock.advance(1000);
    n.dismiss(t.she, a.id);
    t.clock.advance(1000);
    expect(n.clearAll(t.she)).toEqual({ cleared: 2 });
    expect(n.list(t.she)).toEqual({ items: [], unread: 0 });
    expect(n.clearAll(t.she)).toEqual({ cleared: 0 });
    const rows = t.db
      .prepare(
        "SELECT id, dismissed_at, cleared_at FROM notifications WHERE user_id = ? ORDER BY seq",
      )
      .all(t.alice) as Array<{
      id: string;
      dismissed_at: string | null;
      cleared_at: string | null;
    }>;
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.cleared_at).not.toBeNull();
      expect(r.dismissed_at).not.toBeNull();
    }
    // The one she had closed keeps its own closing time.
    expect(rows[0]?.dismissed_at).not.toBe(rows[0]?.cleared_at);
    // A cleared one is gone for dismiss, and new ones start a fresh list.
    expect(code(() => n.dismiss(t.she, a.id))).toBe("not_found");
    n.create(t.bot, { title: "C" });
    expect(n.list(t.she).items.map((x) => x.title)).toEqual(["C"]);
  });

  it("keeps each person's notifications apart", () => {
    const t = composed();
    const n = t.services.notifications;
    const mine = n.create(t.bot, { title: "Mine" });
    const his = n.createFor(t.bob, { title: "His" }, "Alex");
    expect(n.list(t.she).items.map((x) => x.id)).toEqual([mine.id]);
    expect(n.list(t.bobUser).items.map((x) => x.id)).toEqual([his.id]);
    expect(code(() => n.dismiss(t.bobUser, mine.id))).toBe("not_found");
    expect(code(() => n.dismiss(t.she, newId("notification")))).toBe("not_found");
    expect(n.clearAll(t.bobUser)).toEqual({ cleared: 1 });
    expect(n.list(t.she).items).toHaveLength(1);
    expect(n.list(t.she).unread).toBe(1);
  });

  it("refuses an empty or long title, a long body, and links that leave the app", () => {
    const t = composed();
    const n = t.services.notifications;
    const bad = (input: Record<string, unknown>) => {
      try {
        n.create(t.bot, input);
      } catch (e) {
        expect((e as AppError).code).toBe("invalid_input");
        return `${(e as AppError).hint ?? ""} ${JSON.stringify((e as AppError).example ?? "")}`;
      }
      throw new Error(`accepted ${JSON.stringify(input)}`);
    };
    expect(bad({ title: "   " })).toContain("Give the notification a title");
    expect(bad({})).toContain("title");
    expect(bad({ title: "x".repeat(NOTIFICATION_LIMITS.titleChars + 1) })).toContain("At most");
    expect(bad({ title: "ok", body: "x".repeat(NOTIFICATION_LIMITS.bodyChars + 1) })).toContain(
      "At most",
    );
    for (const link of [
      "//evil.example",
      "/api/x",
      "https://evil.example",
      "library/nod_x",
      "/a b",
      "/login",
      "javascript:alert(1)",
    ]) {
      expect(bad({ title: "ok", link }), link).toContain("link");
    }
    expect(bad({ title: "ok", extra: 1 })).toBeTruthy();
    expect(n.list(t.she).items).toEqual([]);
    expect(
      n.create(t.bot, { title: "x".repeat(NOTIFICATION_LIMITS.titleChars) }).title,
    ).toHaveLength(NOTIFICATION_LIMITS.titleChars);
  });
});

describe("notifications over HTTP", () => {
  async function setup() {
    const t = makeTestApp({ services: (deps) => createServices(deps) });
    const hannah = await t.addUser("hannah", "correct horse battery");
    const bob = await t.addUser("bob", "correct horse battery");
    const she = (await t.signIn("hannah", "correct horse battery")).cookies;
    const his = (await t.signIn("bob", "correct horse battery")).cookies;
    const write = createApiKey(
      t.db,
      hannah.id,
      { name: "Claude Code", scope: "write" },
      t.clock.now(),
    );
    const read = createApiKey(t.db, hannah.id, { name: "Looker", scope: "read" }, t.clock.now());
    return { t, hannah, bob, she, his, write: write.secret, read: read.secret };
  }

  it("a write key leaves one (named for the key); she reads, closes and clears; others cannot", async () => {
    const s = await setup();
    const { t } = s;
    expect((await t.request("/api/notifications")).status).toBe(401);
    expect((await t.request("/api/notifications", { body: { title: "x" } })).status).toBe(401);

    const made = await t.request("/api/notifications", {
      bearer: s.write,
      body: { title: "Guide is ready", body: "Check the table.", link: "/doc/doc_x" },
    });
    expect(made.status).toBe(201);
    const n = (made.body as { notification: Notification }).notification;
    expect(Notification.parse(n)).toBeTruthy();
    expect(n).toMatchObject({ title: "Guide is ready", from: "Claude Code", dismissedAt: null });

    // She leaves one herself too: named for her.
    const own = await t.request("/api/notifications", { cookies: s.she, body: { title: "Mine" } });
    expect(own.status).toBe(201);
    expect((own.body as { notification: Notification }).notification.from).toBe("hannah");

    // A key (even read-only) can read; the list is hers only.
    for (const bearer of [s.read, s.write]) {
      const l = (await t.request("/api/notifications", { bearer })).body as NotificationList;
      expect(l.items.map((x) => x.title)).toEqual(["Mine", "Guide is ready"]);
      expect(l.unread).toBe(2);
    }
    expect(
      ((await t.request("/api/notifications", { cookies: s.his })).body as NotificationList).items,
    ).toEqual([]);

    // A key can neither close nor clear.
    for (const bearer of [s.write, s.read]) {
      const d = await t.request(`/api/notifications/${n.id}/dismiss`, { bearer, method: "POST" });
      expect(d.status).toBe(403);
      expect((await t.request("/api/notifications/clear", { bearer, method: "POST" })).status).toBe(
        403,
      );
    }
    // Someone else's session cannot close it: it does not exist for them.
    const other = await t.request(`/api/notifications/${n.id}/dismiss`, {
      cookies: s.his,
      method: "POST",
    });
    expect(other.status).toBe(404);
    expect(
      (await t.request("/api/notifications/ntf_nope/dismiss", { cookies: s.she, method: "POST" }))
        .status,
    ).toBe(404);

    const closed = await t.request(`/api/notifications/${n.id}/dismiss`, {
      cookies: s.she,
      method: "POST",
    });
    expect(closed.status).toBe(200);
    const c = (closed.body as { notification: Notification }).notification;
    expect(c.dismissedAt).not.toBeNull();
    const again = await t.request(`/api/notifications/${n.id}/dismiss`, {
      cookies: s.she,
      method: "POST",
    });
    expect((again.body as { notification: Notification }).notification.dismissedAt).toBe(
      c.dismissedAt,
    );
    expect(
      ((await t.request("/api/notifications", { cookies: s.she })).body as NotificationList).unread,
    ).toBe(1);

    // Removing one is hers alone too: a key is refused, her session removes it.
    const third = (
      (
        await t.request("/api/notifications", {
          cookies: s.she,
          method: "POST",
          body: { title: "Third" },
        })
      ).body as { notification: Notification }
    ).notification;
    const one = await t.request(`/api/notifications/${third.id}/clear`, {
      cookies: s.she,
      method: "POST",
    });
    expect(one.status).toBe(200);
    expect(one.body).toEqual({ cleared: 1 });
    expect(
      (await t.request(`/api/notifications/${third.id}/clear`, { cookies: s.she, method: "POST" }))
        .status,
    ).toBe(404);

    const cleared = await t.request("/api/notifications/clear", { cookies: s.she, method: "POST" });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ cleared: 2 });
    expect((await t.request("/api/notifications", { cookies: s.she })).body).toEqual({
      items: [],
      unread: 0,
    });
    expect((t.db.prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n).toBe(
      3,
    );
    expect(
      (await t.request(`/api/notifications/${n.id}/dismiss`, { cookies: s.she, method: "POST" }))
        .status,
    ).toBe(404);
  });

  it("a read-only key cannot leave one; bad bodies are 400; a foreign origin is refused", async () => {
    const s = await setup();
    const { t } = s;
    const ro = await t.request("/api/notifications", { bearer: s.read, body: { title: "x" } });
    expect(ro.status).toBe(403);
    expect(errorCode(ro.body)).toBe("read_only_key");
    for (const body of [
      { title: "" },
      { title: "ok", link: "//evil" },
      { title: "ok", link: "/api/x" },
      { title: "ok", link: "https://evil.example" },
    ]) {
      const r = await t.request("/api/notifications", { cookies: s.she, body });
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(errorCode(r.body)).toBe("invalid_input");
    }
    expect(
      (await t.request("/api/notifications", { cookies: s.she, body: "not json" })).status,
    ).toBe(400);
    const big = await t.request("/api/notifications", {
      cookies: s.she,
      body: { title: "ok", body: "x".repeat(20_000) },
    });
    expect(big.status).toBe(413);
    const foreign = await t.request("/api/notifications/clear", {
      cookies: s.she,
      method: "POST",
      origin: "https://evil.example",
    });
    expect(foreign.status).toBe(403);
    expect((t.db.prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n).toBe(
      0,
    );
  });
});

describe("the MCP notifications tool", () => {
  it("leaves one for the key's account and lists them; a read-only key is refused", async () => {
    const s = await realSetup();
    const a = await s.agent();
    const left = await a.ok("notifications", {
      action: "leave",
      title: "Study guide is ready",
      body: "Check the dose table.",
      link: "/library/nod_abc",
    });
    expect(left.text).toContain("Left a notification");
    const n = left.structured.notification as Notification;
    expect(n).toMatchObject({ title: "Study guide is ready", from: "agent", dismissedAt: null });
    expect(s.services.notifications.list({ userId: a.user.id } as never).items).toHaveLength(1);

    const listed = await a.ok("notifications", { action: "list" });
    expect(listed.text).toContain("(new)");
    expect(listed.text).toContain(n.id);
    expect(listed.structured.unread).toBe(1);
    s.services.notifications.dismiss(
      {
        userId: a.user.id,
        actor: { type: "user", userId: a.user.id },
        via: "session",
        scope: "write",
      } as never,
      n.id,
    );
    expect((await a.ok("notifications", { action: "list" })).text).toContain("(closed)");

    const badLink = await a.fail("notifications", {
      action: "leave",
      title: "x",
      link: "https://evil.example",
    });
    expect(badLink.error.code).toBe("invalid_input");
    expect((await a.fail("notifications", { action: "close" })).error.code).toBe("invalid_input");

    const reader = await s.agent("hannah", "read");
    expect((await reader.ok("notifications", { action: "list" })).structured.items).toHaveLength(1);
    const denied = await reader.fail("notifications", { action: "leave", title: "x" });
    expect(denied.error.code).toBe("read_only_key");

    // Another account sees none of hers.
    const other = await s.agent("bob");
    expect((await other.ok("notifications", { action: "list" })).structured.items).toEqual([]);

    const { tools } = await a.client.listTools();
    const tool = tools.find((x) => x.name === "notifications");
    expect(tool?.annotations?.readOnlyHint).toBe(false);
    expect(tool?.description).toMatch(/ONE short notification/);
    expect(tool?.description).toMatch(/cannot reply/);
    const start = await a.ok("start_here");
    expect(start.text).toContain("notifications:");
  });
});

describe("admin notify", () => {
  function harness() {
    const base = mkdtempSync(join(tmpdir(), "notes-notify-"));
    const env = { DATA_DIR: join(base, "storage"), DB_PATH: join(base, "db", "notes.db") };
    const out: string[] = [];
    const err: string[] = [];
    const io: CliIo = {
      out: (l) => out.push(l),
      err: (l) => err.push(l),
      readPassword: async () => "",
      interactive: false,
      env,
      hasher: new PasswordHasher(TEST_ARGON2),
    };
    const run = (...argv: string[]) => runAdmin(argv, io);
    const rows = () => {
      const d = openDatabase(env.DB_PATH);
      migrate(d);
      const r = d
        .prepare(
          "SELECT u.username, n.title, n.body, n.link, n.created_by FROM notifications n JOIN users u ON u.id = n.user_id ORDER BY n.seq",
        )
        .all() as Array<{
        username: string;
        title: string;
        body: string;
        link: string | null;
        created_by: string;
      }>;
      d.close();
      return r;
    };
    return { out, err, run, rows };
  }

  it("leaves one for one user, or for every active user", async () => {
    const h = harness();
    await h.run("init-storage", "--create-dir");
    for (const u of ["hannah", "bob", "carol"]) await h.run("create-user", u, "--generate");
    await h.run("disable-user", "carol");
    h.out.length = 0;

    expect(
      await h.run(
        "notify",
        "--user",
        "Hannah",
        "--title",
        "Notes ready",
        "--body",
        "Line one",
        "--link",
        "/library/nod_x",
      ),
    ).toBe(0);
    expect(h.out).toEqual(["Left the notification for 1 user (hannah)."]);
    expect(h.rows()).toEqual([
      {
        username: "hannah",
        title: "Notes ready",
        body: "Line one",
        link: "/library/nod_x",
        created_by: "Alex",
      },
    ]);

    h.out.length = 0;
    expect(
      await h.run("notify", "--all", "--title", "Maintenance tonight", "--from", "The app"),
    ).toBe(0);
    expect(h.out).toEqual(["Left the notification for 2 users."]);
    const rows = h.rows().filter((r) => r.title === "Maintenance tonight");
    expect(rows.map((r) => r.username).sort()).toEqual(["bob", "hannah"]);
    expect(rows.every((r) => r.created_by === "The app" && r.link === null && r.body === "")).toBe(
      true,
    );
  });

  it("refuses a missing target, both targets, an unknown user, a bad title or link", async () => {
    const h = harness();
    await h.run("init-storage", "--create-dir");
    await h.run("create-user", "hannah", "--generate");
    for (const argv of [
      ["notify", "--title", "x"],
      ["notify", "--user", "hannah", "--all", "--title", "x"],
      ["notify", "--user", "nobody", "--title", "x"],
      ["notify", "--user", "hannah"],
      ["notify", "--user", "hannah", "--title", "x", "--link", "//evil"],
      ["notify", "--user", "hannah", "--title", "x", "--link", "https://evil.example"],
    ]) {
      h.err.length = 0;
      expect(await h.run(...argv), argv.join(" ")).toBe(1);
      expect(h.err.join("\n")).toMatch(/invalid_input|not_found/);
    }
    expect(h.rows()).toEqual([]);
  });
});
