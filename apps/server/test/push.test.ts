import { PushStatus, releaseFor } from "@notes/schema";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";
import { createTestDatabase } from "../src/db/client.js";
import { createApiKey } from "../src/domains/accounts/keys.js";
import {
  createPushService,
  type PushSender,
  type PushSendResult,
  type PushTarget,
  updatePayload,
} from "../src/domains/push/index.js";
import { createServices } from "../src/services.js";
import { userAuth } from "./documents-helpers.js";
import { Clock, errorCode, makeTestApp } from "./helpers.js";

// Stand-ins of the right length only. They are not a real key pair and nothing is ever sent with them.
const PUBLIC = Buffer.alloc(65, 4).toString("base64url");
const PRIVATE = Buffer.alloc(32, 7).toString("base64url");
const KEYS = { VAPID_PUBLIC_KEY: PUBLIC, VAPID_PRIVATE_KEY: PRIVATE };

const sub = (n: number | string) => ({
  endpoint: `https://push.example.com/send/${n}`,
  keys: { p256dh: `BNkey${n}`, auth: `auth${n}` },
  expirationTime: null,
});

/** A sender that records what it was asked to send and answers what the test says. */
function fakeSender(answer: (target: PushTarget) => PushSendResult = () => ({ status: "sent" })) {
  const sent: Array<{ endpoint: string; payload: unknown }> = [];
  const sender: PushSender = async (target, payload) => {
    sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
    return answer(target);
  };
  return { sent, sender };
}

describe("push config", () => {
  it("is off without keys, and needs both keys or neither", () => {
    const off = loadConfig({ NODE_ENV: "test" });
    expect(off.VAPID_PUBLIC_KEY).toBeUndefined();
    expect(off.VAPID_SUBJECT).toBeUndefined();
    // Empty values (as an example env file leaves them) are the same as unset.
    expect(
      loadConfig({ NODE_ENV: "test", VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "" })
        .VAPID_PUBLIC_KEY,
    ).toBeUndefined();
    expect(() =>
      loadConfig({ NODE_ENV: "test", VAPID_PUBLIC_KEY: PUBLIC, VAPID_SUBJECT: "https://a.b" }),
    ).toThrow(/VAPID_PRIVATE_KEY/);
    expect(() =>
      loadConfig({ NODE_ENV: "test", VAPID_PRIVATE_KEY: PRIVATE, VAPID_SUBJECT: "https://a.b" }),
    ).toThrow(/VAPID_PUBLIC_KEY/);
  });

  it("checks the keys' shape and wants an https sender address", () => {
    const base = { NODE_ENV: "test", VAPID_SUBJECT: "https://notes.example.app" };
    expect(() => loadConfig({ ...base, ...KEYS, VAPID_PUBLIC_KEY: "short" })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, ...KEYS, VAPID_PRIVATE_KEY: `${PRIVATE}!` })).toThrow(
      /VAPID_PRIVATE_KEY/,
    );
    expect(() => loadConfig({ ...base, ...KEYS, VAPID_SUBJECT: "mailto:someone" })).toThrow(
      /VAPID_SUBJECT/,
    );
    // The default origin in development is http, so a subject must be given there.
    expect(() => loadConfig({ NODE_ENV: "test", ...KEYS })).toThrow(/VAPID_SUBJECT/);
    expect(loadConfig({ ...base, ...KEYS }).VAPID_SUBJECT).toBe("https://notes.example.app");
    // With an https APP_ORIGIN the subject defaults to it.
    expect(
      loadConfig({ NODE_ENV: "test", APP_ORIGIN: "https://notes.example.app", ...KEYS })
        .VAPID_SUBJECT,
    ).toBe("https://notes.example.app");
  });
});

describe("push over HTTP", () => {
  async function setup(env: Record<string, string> = { ...KEYS, VAPID_SUBJECT: "https://a.b" }) {
    const fake = fakeSender();
    const t = makeTestApp({
      env,
      services: (deps) => createServices(deps, { push: { sender: fake.sender, log: () => {} } }),
    });
    const hannah = await t.addUser("hannah", "correct horse battery");
    await t.addUser("bob", "correct horse battery");
    const she = (await t.signIn("hannah", "correct horse battery")).cookies;
    const his = (await t.signIn("bob", "correct horse battery")).cookies;
    const write = createApiKey(t.db, hannah.id, { name: "Agent", scope: "write" }, t.clock.now());
    const rows = () =>
      t.db
        .prepare("SELECT endpoint, user_id, user_agent FROM push_subscriptions ORDER BY endpoint")
        .all() as Array<{ endpoint: string; user_id: string; user_agent: string | null }>;
    return { t, hannah, she, his, write: write.secret, rows, fake };
  }

  it("says whether push is available, to a session only", async () => {
    const s = await setup();
    const on = await s.t.request("/api/push", { cookies: s.she });
    expect(on.status).toBe(200);
    expect(PushStatus.parse(on.body)).toEqual({ available: true, publicKey: PUBLIC });
    expect((await s.t.request("/api/push")).status).toBe(401);
    expect((await s.t.request("/api/push", { bearer: s.write })).status).toBe(403);

    const off = await setup({});
    expect((await off.t.request("/api/push", { cookies: off.she })).body).toEqual({
      available: false,
      publicKey: null,
    });
    const refused = await off.t.request("/api/push/subscribe", { cookies: off.she, body: sub(1) });
    expect(refused.status).toBe(404);
    expect(off.rows()).toEqual([]);
  });

  it("her session signs a browser up and off; an API key cannot", async () => {
    const s = await setup();
    const { t } = s;
    const made = await t.request("/api/push/subscribe", {
      cookies: s.she,
      body: sub(1),
      headers: { "user-agent": "Safari on iPhone" },
    });
    expect(made.status).toBe(200);
    expect(made.body).toEqual({ subscribed: true });
    expect(s.rows()).toEqual([
      { endpoint: sub(1).endpoint, user_id: s.hannah.id, user_agent: "Safari on iPhone" },
    ]);
    // Signing up again (the browser renewed its keys) keeps one row.
    expect((await t.request("/api/push/subscribe", { cookies: s.she, body: sub(1) })).status).toBe(
      200,
    );
    expect(s.rows()).toHaveLength(1);

    // An API key, even a write key, can neither sign up nor sign off.
    const keyUp = await t.request("/api/push/subscribe", { bearer: s.write, body: sub(2) });
    expect(keyUp.status).toBe(403);
    const keyOff = await t.request("/api/push/unsubscribe", {
      bearer: s.write,
      body: { endpoint: sub(1).endpoint },
    });
    expect(keyOff.status).toBe(403);
    expect(s.rows()).toHaveLength(1);

    // Another site cannot do it with her cookie.
    const cross = await t.request("/api/push/subscribe", {
      cookies: s.she,
      body: sub(3),
      origin: "https://evil.example",
    });
    expect(cross.status).toBe(403);

    const gone = await t.request("/api/push/unsubscribe", {
      cookies: s.she,
      body: { endpoint: sub(1).endpoint },
    });
    expect(gone.body).toEqual({ removed: 1 });
    expect(s.rows()).toEqual([]);
  });

  it("another person cannot sign off her browser", async () => {
    const s = await setup();
    await s.t.request("/api/push/subscribe", { cookies: s.she, body: sub(1) });
    const his = await s.t.request("/api/push/unsubscribe", {
      cookies: s.his,
      body: { endpoint: sub(1).endpoint },
    });
    expect(his.status).toBe(200);
    expect(his.body).toEqual({ removed: 0 });
    expect(s.rows()).toHaveLength(1);
  });

  it("refuses a subscription that is not one", async () => {
    const s = await setup();
    const bad = async (body: unknown) => {
      const res = await s.t.request("/api/push/subscribe", { cookies: s.she, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(errorCode(res.body)).toBe("invalid_input");
    };
    await bad({ ...sub(1), endpoint: "http://push.example.com/x" });
    await bad({ ...sub(1), endpoint: "javascript:alert(1)" });
    await bad({ ...sub(1), endpoint: `https://push.example.com/${"x".repeat(2100)}` });
    await bad({ endpoint: sub(1).endpoint });
    await bad({ ...sub(1), keys: { p256dh: "has spaces", auth: "ok" } });
    await bad({ ...sub(1), keys: { p256dh: "x".repeat(300), auth: "ok" } });
    await bad("not json at all");
    expect(s.rows()).toEqual([]);
  });

  it("keeps at most 20 browsers per person, dropping the oldest", async () => {
    const s = await setup();
    for (let i = 0; i < 22; i++) {
      s.t.clock.advance(1000);
      await s.t.request("/api/push/subscribe", { cookies: s.she, body: sub(100 + i) });
    }
    const left = s.rows().map((r) => r.endpoint);
    expect(left).toHaveLength(20);
    expect(left).not.toContain(sub(100).endpoint);
    expect(left).not.toContain(sub(101).endpoint);
    expect(left).toContain(sub(121).endpoint);
  });
});

describe("announcing an update", () => {
  function setup(answer?: (target: PushTarget) => PushSendResult) {
    const db = createTestDatabase();
    const clock = new Clock();
    const fake = fakeSender(answer);
    const logged: string[] = [];
    const service = createPushService(
      { db, now: clock.now, config: { ...KEYS, VAPID_SUBJECT: "https://a.b" } },
      { sender: fake.sender, log: (m) => logged.push(m) },
    );
    const she = userAuth("usr_she");
    const count = () =>
      (db.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").get() as { n: number }).n;
    return { db, service, fake, she, logged, count };
  }

  it("sends nothing the first time, once for a newer version, and never again for the same one", async () => {
    const s = setup();
    s.service.subscribe(s.she, sub(1));
    s.service.subscribe(userAuth("usr_other"), sub(2));

    expect(await s.service.announce("1.4.0")).toMatchObject({ skipped: "first_run", sent: 0 });
    expect(s.fake.sent).toEqual([]);
    expect(await s.service.announce("1.4.0")).toMatchObject({ skipped: "not_newer" });
    expect(s.fake.sent).toEqual([]);

    expect(await s.service.announce("1.10.0")).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(s.fake.sent.map((x) => x.endpoint).sort()).toEqual([sub(1).endpoint, sub(2).endpoint]);
    expect(s.fake.sent[0]?.payload).toEqual(updatePayload("1.10.0"));

    // A restart on the same version, or going back to an older one, sends nothing.
    expect(await s.service.announce("1.10.0")).toMatchObject({ skipped: "not_newer" });
    expect(await s.service.announce("1.9.9")).toMatchObject({ skipped: "not_newer" });
    expect(s.fake.sent).toHaveLength(2);
  });

  it("uses the changelog title, or a plain sentence for a version without an entry", () => {
    const known = releaseFor("1.4.0");
    expect(known).not.toBeNull();
    expect(updatePayload("1.4.0")).toEqual({
      title: "Notes was updated to 1.4.0",
      body: known?.title,
      url: "/",
    });
    expect(updatePayload("99.0.0").body).toBe(
      "A new version of the app is ready. Open it to see what changed.",
    );
  });

  it("forgets a browser the push service says is gone, and logs and skips other failures", async () => {
    const s = setup((target) => {
      if (target.endpoint.endsWith("/gone")) return { status: "gone" };
      if (target.endpoint.endsWith("/broken")) return { status: "failed", reason: "answered 500" };
      if (target.endpoint.endsWith("/throws")) throw new Error("socket closed");
      return { status: "sent" };
    });
    for (const n of ["ok", "gone", "broken", "throws"]) s.service.subscribe(s.she, sub(n));
    await s.service.announce("1.0.0");
    expect(await s.service.announce("1.1.0")).toEqual({ sent: 1, removed: 1, failed: 2 });
    const left = (
      s.db.prepare("SELECT endpoint FROM push_subscriptions").all() as Array<{ endpoint: string }>
    ).map((r) => r.endpoint);
    expect(left.sort()).toEqual([
      sub("broken").endpoint,
      sub("ok").endpoint,
      sub("throws").endpoint,
    ]);
    expect(s.logged).toHaveLength(2);
    // The address works like a password for that browser, so it is never written to the log.
    expect(s.logged.join("\n")).not.toContain("push.example.com");
  });

  it("does nothing at all when push is not set up", async () => {
    const db = createTestDatabase();
    const fake = fakeSender();
    const service = createPushService(
      { db, now: () => 0, config: {} },
      { sender: fake.sender, log: () => {} },
    );
    expect(service.status()).toEqual({ available: false, publicKey: null });
    expect(await service.announce("1.0.0")).toMatchObject({ skipped: "unavailable" });
    expect(db.prepare("SELECT COUNT(*) AS n FROM push_announced").get()).toEqual({ n: 0 });
    expect(fake.sent).toEqual([]);
  });
});
