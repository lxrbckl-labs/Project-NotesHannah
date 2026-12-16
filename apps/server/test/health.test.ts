import { readFileSync } from "node:fs";
import { releaseFor } from "@notes/schema";
import { describe, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { ConfigError, loadConfig } from "../src/config.js";

describe("GET /healthz", () => {
  test("returns ok and the version", async () => {
    const app = createApp(loadConfig({ NODE_ENV: "test" }));
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    // The repo's one version number (tools/version.mjs), read from the root package.json so this test never
    // has to change when the number does.
    const root = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(root.version).toMatch(/^\d+\.\d+\.\d+$/);
    const body = (await res.json()) as { ok: boolean; version: string; release: unknown };
    expect(body.ok).toBe(true);
    expect(body.version).toBe(root.version);
    // The changelog entry of the running version, for pages still on an older one.
    expect(body.release).toEqual(releaseFor(root.version));
  });
});

describe("config", () => {
  test("fails fast with a clear message", () => {
    expect(() => loadConfig({ PORT: "not-a-port" })).toThrow(ConfigError);
    expect(() => loadConfig({ PORT: "not-a-port" })).toThrow(/PORT/);
  });
});
