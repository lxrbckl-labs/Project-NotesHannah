import { readFileSync } from "node:fs";
import { releaseFor } from "@notes/schema";
import { Hono } from "hono";

/** The version of the running server, from its package.json. */
export function readVersion(): string {
  const raw = readFileSync(new URL("../../../package.json", import.meta.url), "utf8");
  return (JSON.parse(raw) as { version: string }).version;
}

/**
 * Which build is running, and its changelog entry (packages/schema/src/changelog.ts). A page that is still
 * on an older build asks here once a minute: a different version means an update went live, and the entry
 * tells her what changed before she refreshes (apps/web/src/features/changelog).
 */
export const healthRoutes = new Hono().get("/healthz", (c) => {
  const version = readVersion();
  return c.json({ ok: true as const, version, release: releaseFor(version) });
});
