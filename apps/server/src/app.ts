import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { SCHEMA_VERSION } from "@notes/schema";
import { type Context, Hono } from "hono";
import { type Config, webDistDir } from "./config.js";
import { createTestDatabase, type Db } from "./db/client.js";
import { PasswordHasher } from "./domains/accounts/passwords.js";
import { accountRoutes, keyRoutes } from "./domains/accounts/routes.js";
import { activityRoutes } from "./domains/activity/index.js";
import { calendarRoutes } from "./domains/calendar/index.js";
import { cardSetsRoutes } from "./domains/cards/index.js";
import { conceptsRoutes } from "./domains/concepts/index.js";
import { documentsRoutes } from "./domains/documents/index.js";
import { examsRoutes } from "./domains/exams/index.js";
import { filesRoutes } from "./domains/files/index.js";
import { healthRoutes } from "./domains/health/routes.js";
import { libraryRoutes } from "./domains/library/index.js";
import { marginNotesRoutes } from "./domains/margin-notes/index.js";
import { notificationsRoutes } from "./domains/notifications/index.js";
import { practiceRoutes } from "./domains/practice/index.js";
import { backgroundRoutes, preferencesRoutes } from "./domains/preferences/index.js";
import { pushRoutes } from "./domains/push/index.js";
import { referencesRoutes } from "./domains/references/index.js";
import { requestsRoutes } from "./domains/requests/index.js";
import { searchRoutes } from "./domains/search/index.js";
import type { AppEnv } from "./http/auth-context.js";
import { authenticate } from "./http/authenticate.js";
import type { ServerDeps } from "./http/deps.js";
import { AppError, handleError } from "./http/errors.js";
import { originCheck, securityHeaders } from "./http/security.js";
import { mcpRoutes } from "./mcp/index.js";
import { createServices, type Services } from "./services.js";

export const SCHEMA_VERSION_IN_USE = SCHEMA_VERSION;

const API_PREFIXES = ["/api", "/mcp", "/healthz"];

export interface AppOptions {
  /** The opened, migrated database. Optional only under NODE_ENV=test (an in-memory one is made). */
  db?: Db;
  now?: () => number;
  hasher?: PasswordHasher;
  /** The one set of domain services. Optional: the app builds them over `db` when left out. */
  services?: Services;
}

function notFound(): never {
  throw new AppError("not_found", "No such route.");
}

export function createApp(config: Config, options: AppOptions = {}): Hono<AppEnv> {
  let db = options.db;
  if (!db) {
    if (config.NODE_ENV !== "test") throw new Error("createApp needs an opened database.");
    db = createTestDatabase();
  }
  const deps: ServerDeps = {
    config,
    db,
    now: options.now ?? Date.now,
    hasher: options.hasher ?? new PasswordHasher(),
  };
  // One instance of each domain service, shared by every route (and by the MCP layer).
  const services = options.services ?? createServices(deps, {});
  // Have the dummy hash ready so the first unknown-username sign-in is not faster.
  void deps.hasher.warmUp();

  const app = new Hono<AppEnv>();
  app.onError(handleError);
  app.notFound((c) => handleError(new AppError("not_found", "No such route."), c));
  app.use("*", securityHeaders(config));

  // Crawlers stay out; an agent that arrives by URL finds its guide.
  app.get("/robots.txt", (c) =>
    c.text("User-agent: *\nDisallow: /\n\n# AI agents: see /agents.txt for how to connect.\n"),
  );
  app.route("/", healthRoutes);

  app.use("/api/*", authenticate(deps));
  app.use("/api/*", originCheck(config));
  app.route("/api", accountRoutes(deps));
  app.route("/api", keyRoutes(deps));
  app.route("/api", preferencesRoutes(deps));
  app.route("/api", backgroundRoutes(deps));
  app.route("/api", calendarRoutes(deps));
  // Library routes carry their full /api paths; the search is the unified one, mounted below.
  app.route("/", libraryRoutes(db, { service: services.library, nameSearch: false }));
  app.route("/", searchRoutes(services.search));
  // Files routes carry their full /api paths; PUT /api/uploads/:token is credentialed by its token alone.
  app.route("/", filesRoutes(deps, {}, services.files));
  app.route("/api", documentsRoutes(deps, {}, services.documents));
  app.route("/api", activityRoutes(deps, services));
  app.route("/api", practiceRoutes(deps, services.practice));
  app.route("/api", examsRoutes(deps, services.exams));
  app.route("/api", cardSetsRoutes(deps, services.practice));
  app.route("/api", requestsRoutes(deps, {}, services.requests));
  app.route("/api", referencesRoutes(services.references));
  app.route("/api", marginNotesRoutes(services.marginNotes));
  app.route("/api", notificationsRoutes(services.notifications));
  app.route("/api", pushRoutes(services.push));
  // The drug-name check is off unless RXNORM_CHECK=1 (see docs/concepts.md).
  app.route("/api", conceptsRoutes(deps, {}, services.concepts));
  // The agent front door: POST /mcp (API key only) and GET /agents.txt.
  app.route("/", mcpRoutes(deps, services));

  // Unknown API-ish paths are ApiError 404s, never the SPA shell.
  for (const prefix of ["/api", "/mcp"]) {
    app.all(`${prefix}/*`, () => notFound());
    app.all(prefix, () => notFound());
  }

  if (config.NODE_ENV === "production") {
    const dist = webDistDir(config);
    const indexPath = join(dist, "index.html");
    if (!existsSync(indexPath)) {
      throw new Error(`Built web app not found at ${indexPath}. Run \`pnpm build\` first.`);
    }
    const indexHtml = readFileSync(indexPath, "utf8");
    // The shell names the current build's files, so it is never served from a cache, however it is asked for.
    const shell = (c: Context) => {
      c.header("Cache-Control", "no-cache");
      return c.html(indexHtml);
    };
    app.get("/", shell);
    app.get("/index.html", shell);
    app.use("*", serveStatic({ root: relative(process.cwd(), dist) || "." }));
    app.get("*", (c) => {
      if (API_PREFIXES.some((p) => c.req.path === p || c.req.path.startsWith(`${p}/`))) {
        return notFound();
      }
      // A missing file is a 404, never the page shell. After a rebuild, a tab still on the old build asks for
      // script files that no longer exist; answering those with HTML breaks it with a confusing error.
      if (isFilePath(c.req.path)) return c.text("Not found", 404);
      return shell(c);
    });
  }
  return app;
}

/** True for a request that names a file (anything under /assets, or a last segment with an extension). */
export function isFilePath(path: string): boolean {
  return path.startsWith("/assets/") || /\.[a-z0-9]{2,5}$/i.test(path.split("/").pop() ?? "");
}
