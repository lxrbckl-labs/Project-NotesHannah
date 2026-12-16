import {
  type ApiError,
  type ApiKey,
  BACKGROUND_MAX_BYTES,
  BACKGROUND_MAX_PHOTOS,
  type BackgroundInterval,
  type BackgroundPhoto,
  ChangePasswordInput,
  COURSE_SECTIONS,
  CreateApiKeyInput,
  CreateNodeInput,
  CreateNotificationInput,
  CreateReferenceInput,
  CreateRequestInput,
  canContain,
  canTransition,
  EditRequestInput,
  type FileType,
  type HomePage,
  isFixed,
  kindNeedsMessage,
  type LibraryNode,
  LoginInput,
  MAX_FOLDER_DEPTH,
  MoveNodeInput,
  type NodeWithLinks,
  type Notification,
  newId,
  type Page,
  PreferencesPatch,
  type ReferenceKind,
  type RequestAction,
  type RequestAttachment,
  type RequestStatus,
  referenceSourceOf,
  resolveTabOrder,
  type SavedReference,
  type SourceFile,
  type StudyRequest,
  type StudyRequestContext,
  type Transcript,
  UpdateNodeInput,
  UpdateReferenceInput,
  type User,
} from "@notes/schema";
import { SLIDE_TYPES, TEXT_TYPES, UPLOAD_TYPES_WORDS } from "../lib/fileTypes";
import {
  MOCK_PASSWORD,
  MOCK_USERNAME,
  makePages,
  type SeedActivity,
  type SeedBlock,
  seedLibrary,
} from "./seed";

export interface MockSnapshot {
  nodes: LibraryNode[];
  files: SourceFile[];
  pages: Page[];
  transcripts: Transcript[];
  blocks: SeedBlock[];
  activity: SeedActivity[];
  recents: string[];
  keys: Array<{ key: ApiKey; secret: string }>;
  signedIn: boolean;
  password: string;
  /** Saved references (the references domain). Missing in snapshots from before it existed. */
  references?: MockReference[];
  /** Her saved tab order (the preferences store); absent means the default. */
  tabOrder?: string[] | null;
  /** Her requests to agents (the requests domain). Missing in snapshots from before they were mirrored. */
  requests?: MockRequest[];
  /** Her background photos (ids and times only; the mock keeps no bytes). Missing in older snapshots. */
  backgroundPhotos?: BackgroundPhoto[];
  /** How often the background changes (the preferences store); absent means the default. */
  backgroundInterval?: BackgroundInterval;
}

/** A request as the mock keeps it: attached files as references, resolved when it is read. */
export type MockRequest = Omit<StudyRequest, "attachments"> & {
  attachments: Array<{ fileId: string; name: string }>;
};

/** A saved reference as the mock keeps it; places are resolved when it is read. */
export interface MockReference {
  id: string;
  title: string;
  url: string;
  note: string;
  kind: ReferenceKind | null;
  favourite: boolean;
  nodeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MockOptions {
  /** Pause before every answer, to make loading states visible in dev. */
  latencyMs?: number;
  /** Called after every request that changed state (the browser install saves a snapshot). */
  onChange?: (snapshot: MockSnapshot) => void;
  snapshot?: MockSnapshot;
  /** Clock, for tests. */
  now?: () => number;
  /** How long a new upload stays "converting" before it is converted (0: at once). */
  convertMs?: number;
}

const STATUS: Record<string, number> = {
  unauthenticated: 401,
  forbidden: 403,
  read_only_key: 403,
  not_found: 404,
  invalid_input: 400,
  conflict: 409,
  rate_limited: 429,
  too_large: 413,
  storage_unavailable: 503,
  internal: 500,
};

class Fail extends Error {
  constructor(readonly error: ApiError) {
    super(error.message);
  }
}

function fail(code: ApiError["code"], message: string, hint?: string, example?: unknown): never {
  throw new Fail({ code, message, hint, example });
}

const KIND_LABEL: Record<string, string> = {
  root: "The top of the library",
  term: "A term",
  course: "A course",
  section: "A section",
  folder: "A folder",
  lecture: "A lecture",
  document: "A document",
};

const ALLOWED_IN: Record<string, string> = {
  root: "terms",
  term: "courses",
  course: "sections",
  section: "folders, lectures and documents",
  folder: "folders, lectures and documents",
  lecture: "documents",
  document: "nothing",
};

function secretFor(scope: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  const bytes = crypto.getRandomValues(new Uint8Array(43));
  let body = "";
  for (const byte of bytes) body += alphabet[byte % alphabet.length];
  return `nh_${scope}_${body}`;
}

/** The server contract from docs/api.md, in memory. Used for dev, unit tests and Playwright. */
export function createMockBackend(options: MockOptions = {}) {
  const now = options.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  const user: User = {
    id: "",
    username: MOCK_USERNAME,
    displayName: "Hannah",
    createdAt: "2026-08-20T14:00:00.000Z",
    disabledAt: null,
  };

  let nodes: LibraryNode[];
  let files: SourceFile[];
  let pages: Page[];
  let transcripts: Transcript[];
  let blocks: SeedBlock[];
  let activity: SeedActivity[];
  const convertMs = options.convertMs ?? 0;
  let recents: string[];
  let keys: Array<{ key: ApiKey; secret: string }>;
  let references: MockReference[] = [];
  let tabOrder: string[] | null = null;
  let requests: MockRequest[] = [];
  /** Notifications left for her (features/notifications); none until a test leaves one. */
  let notifications: Notification[] = [];
  /** Her saved instructions for agent requests (the preferences store). */
  let instructions: unknown[] = [];
  /** Whether the keyboard shortcut badges show (Settings). */
  let shortcutBadges = false;
  /** Where the header's mark leads (Settings, "Home page"). */
  let homePage: HomePage = "library";
  /** Seconds before a notification's corner card closes by itself; null is never (Settings). */
  let notificationTimeout: number | null = null;
  /** Her background photos (Settings, Background): ids only, the mock keeps no bytes. */
  let backgroundPhotos: BackgroundPhoto[] = [];
  /** How often the background changes between her photos (Settings, Background). */
  let backgroundInterval: BackgroundInterval = "5m";
  let signedIn = false;
  let password = MOCK_PASSWORD;
  let failedLogins = 0;
  let lockedUntil = 0;

  function load(snapshot?: MockSnapshot) {
    if (snapshot) {
      nodes = snapshot.nodes;
      files = snapshot.files ?? [];
      pages = snapshot.pages ?? [];
      transcripts = snapshot.transcripts ?? [];
      blocks = snapshot.blocks ?? [];
      activity = snapshot.activity ?? [];
      recents = snapshot.recents;
      keys = snapshot.keys;
      references = snapshot.references ?? [];
      tabOrder = snapshot.tabOrder ?? null;
      requests = snapshot.requests ?? [];
      backgroundPhotos = snapshot.backgroundPhotos ?? [];
      backgroundInterval = snapshot.backgroundInterval ?? "5m";
      signedIn = snapshot.signedIn;
      password = snapshot.password;
      user.id = nodes[0]?.userId ?? newId("user");
      return;
    }
    user.id = newId("user");
    const seed = seedLibrary(user.id);
    nodes = seed.nodes;
    files = seed.files;
    pages = seed.pages;
    transcripts = seed.transcripts;
    blocks = seed.blocks;
    activity = seed.activity;
    recents = seed.recents;
    references = [];
    tabOrder = null;
    requests = [];
    backgroundPhotos = [];
    backgroundInterval = "5m";
    signedIn = false;
    password = MOCK_PASSWORD;
    keys = [
      {
        key: {
          id: newId("apiKey"),
          userId: user.id,
          name: "Claude Code",
          scope: "write",
          preview: "nh_write_Qm7",
          createdAt: "2026-10-02T16:30:00.000Z",
          lastUsedAt: "2026-11-14T21:05:00.000Z",
          revokedAt: null,
        },
        secret: "",
      },
      {
        key: {
          id: newId("apiKey"),
          userId: user.id,
          name: "Old laptop",
          scope: "read",
          preview: "nh_read_x2K",
          createdAt: "2026-09-01T09:00:00.000Z",
          lastUsedAt: null,
          revokedAt: "2026-09-20T12:00:00.000Z",
        },
        secret: "",
      },
    ];
  }
  load(options.snapshot);

  const byId = (id: string) => nodes.find((n) => n.id === id);
  const siblings = (parentId: string | null) =>
    nodes
      .filter((n) => n.parentId === parentId && !n.trashedAt)
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const childrenOf = (id: string) => nodes.filter((n) => n.parentId === id);

  function ancestorsOf(node: LibraryNode): LibraryNode[] {
    const chain: LibraryNode[] = [];
    let cursor = node.parentId ? byId(node.parentId) : undefined;
    while (cursor) {
      chain.unshift(cursor);
      cursor = cursor.parentId ? byId(cursor.parentId) : undefined;
    }
    return chain;
  }

  function withLinks(node: LibraryNode): NodeWithLinks {
    const chain = ancestorsOf(node);
    return {
      ...node,
      path: [...chain, node].map((n) => n.name).join(" / "),
      ancestors: chain.map((n) => n.id),
      childCount: childrenOf(node.id).filter((c) => !c.trashedAt).length,
      fileCount: files.filter((f) => f.nodeId === node.id && !f.trashedAt).length,
    };
  }

  function folderDepth(node: LibraryNode | null): number {
    let depth = 0;
    let cursor = node;
    while (cursor && (cursor.kind === "folder" || cursor.kind === "section")) {
      if (cursor.kind === "folder") depth++;
      cursor = cursor.parentId ? (byId(cursor.parentId) ?? null) : null;
    }
    return depth;
  }

  /** Folder levels at and below this node (a folder is 1 + its deepest folder child). */
  function folderHeight(node: LibraryNode): number {
    const below = Math.max(0, ...childrenOf(node.id).map((c) => folderHeight(c)));
    return node.kind === "folder" ? 1 + below : below;
  }

  function descendantsOf(id: string): LibraryNode[] {
    const out: LibraryNode[] = [];
    for (const child of childrenOf(id)) out.push(child, ...descendantsOf(child.id));
    return out;
  }

  function needNode(id: string): LibraryNode {
    const node = byId(id);
    if (!node) fail("not_found", "That item does not exist.", "It may have been deleted.");
    return node;
  }

  function needLive(id: string): LibraryNode {
    const node = needNode(id);
    if (node.trashedAt) {
      fail("conflict", `"${node.name}" is in the trash.`, "Restore it first.");
    }
    return node;
  }

  function checkPlacement(
    child: { kind: LibraryNode["kind"]; height?: number },
    parent: LibraryNode | null,
  ) {
    const where = parent?.kind ?? "root";
    if (!canContain(parent?.kind ?? null, child.kind)) {
      fail(
        "invalid_input",
        `${KIND_LABEL[child.kind]} cannot go ${
          parent ? `inside ${KIND_LABEL[parent.kind]?.toLowerCase()}` : "at the top of the library"
        }.`,
        `${KIND_LABEL[where]} holds ${ALLOWED_IN[where]}.`,
        { parentId: parent?.id ?? null },
      );
    }
    if (child.kind === "folder" || child.height) {
      const total = folderDepth(parent) + (child.height ?? 1);
      if (total > MAX_FOLDER_DEPTH) {
        fail(
          "invalid_input",
          `Folders can only be nested ${MAX_FOLDER_DEPTH} levels deep.`,
          "Pick a shallower place, or put it in the section itself.",
        );
      }
    }
  }

  function nextSortKey(parentId: string | null): string {
    const last = siblings(parentId).at(-1);
    return String(Number(last?.sortKey ?? 0) + 1).padStart(12, "0");
  }

  function renumber(ordered: LibraryNode[]) {
    ordered.forEach((n, i) => {
      n.sortKey = String(i + 1).padStart(12, "0");
    });
  }

  function touch(id: string) {
    recents = [id, ...recents.filter((r) => r !== id)].slice(0, 20);
  }

  function cloneTree(source: LibraryNode, parentId: string | null, sortKey: string, name: string) {
    const copy: LibraryNode = {
      ...structuredClone(source),
      id: newId("node"),
      parentId,
      name,
      sortKey,
      favourite: false,
      createdAt: iso(),
      updatedAt: iso(),
    };
    nodes.push(copy);
    for (const child of siblings(source.id)) cloneTree(child, copy.id, child.sortKey, child.name);
    return copy;
  }

  function list(items: NodeWithLinks[]) {
    return { items, nextCursor: null };
  }

  function body<T>(
    schema: {
      safeParse(v: unknown): {
        success: boolean;
        data?: T;
        error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
      };
    },
    value: unknown,
  ): T {
    const result = schema.safeParse(value);
    if (!result.success || result.data === undefined) {
      const issue = result.error?.issues[0];
      const where = issue?.path.length ? ` (${issue.path.map(String).join(".")})` : "";
      fail(
        "invalid_input",
        `${issue?.message ?? "Invalid input"}${where}`,
        "Check the request body against the API contract.",
      );
    }
    return result.data;
  }

  // ---- source files -----------------------------------------------------------------------

  const fileById = (id: string) => files.find((f) => f.id === id);
  function needFile(id: string): SourceFile {
    const f = fileById(id);
    if (!f) fail("not_found", "That file does not exist.");
    return f;
  }
  function needLiveFile(id: string, action: string): SourceFile {
    const f = needFile(id);
    if (f.trashedAt)
      fail(
        "conflict",
        `This file is in the trash, so it cannot be ${action}.`,
        "Restore it first.",
      );
    return f;
  }
  const pagesOfFile = (id: string) =>
    pages.filter((p) => p.fileId === id).sort((a, b) => a.index - b.index);
  const currentTranscript = (pageId: string) =>
    transcripts.filter((t) => t.pageId === pageId).sort((a, b) => b.revision - a.revision)[0] ??
    null;

  /** The state machine's derived part: converted / transcribed / filed follow the facts. */
  function recompute(f: SourceFile) {
    if (!["converted", "transcribed", "filed"].includes(f.status)) return;
    const ps = pagesOfFile(f.id);
    const done = ps.length > 0 && ps.every((p) => currentTranscript(p.id));
    f.status = !done ? "converted" : f.nodeId ? "filed" : "transcribed";
  }

  /** Move converting files along: after convertMs they are converted (or fail on tell-tale names). */
  function tick() {
    for (const f of files) {
      if (f.status !== "converting" || now() - Date.parse(f.createdAt) < convertMs) continue;
      const name = f.originalName.toLowerCase();
      if (name.includes("corrupt") || name.includes("encrypted") || name.includes("pages")) {
        f.status = "failed";
        f.errorCode = name.includes("encrypted")
          ? "encrypted_file"
          : name.includes("pages")
            ? "too_many_pages"
            : "corrupt_file";
        f.errorMessage =
          f.errorCode === "encrypted_file"
            ? "This file is password protected."
            : f.errorCode === "too_many_pages"
              ? "This file has more than 500 pages."
              : "This file could not be read; it looks damaged.";
      } else {
        f.status = "converted";
        f.pageCount = SLIDE_TYPES.has(f.type) || TEXT_TYPES.has(f.type) ? 6 : 1;
        pages.push(...makePages(f));
        recompute(f);
      }
      f.updatedAt = iso();
    }
  }

  function checkFilePlace(nodeId: string): LibraryNode {
    const node = needNode(nodeId);
    const fine =
      !node.trashedAt &&
      (node.kind === "lecture" ||
        node.kind === "folder" ||
        (node.kind === "section" && node.section === "sources"));
    if (!fine) {
      fail(
        "invalid_input",
        node.trashedAt
          ? "That library item is in the trash."
          : `A source file cannot be filed under a ${node.kind}.`,
        "File it under a lecture, a folder, or the Sources section of a course.",
        { nodeId: "nod_..." },
      );
    }
    return node;
  }

  const TYPES: Array<[RegExp, FileType]> = [
    [/\.pdf$/i, "pdf"],
    [/\.(pptx|pptm|ppsx)$/i, "pptx"],
    [/\.(ppt|pps)$/i, "ppt"],
    [/\.(docx|docm)$/i, "docx"],
    [/\.doc$/i, "doc"],
    [/\.odp$/i, "odp"],
    [/\.odt$/i, "odt"],
    [/\.jpe?g$/i, "jpeg"],
    [/\.png$/i, "png"],
    [/\.hei[cf]$/i, "heic"],
    [/\.webp$/i, "webp"],
    [/\.gif$/i, "gif"],
    [/\.tiff?$/i, "tiff"],
    [/\.avif$/i, "avif"],
    [/\.bmp$/i, "bmp"],
  ];

  /** The multipart upload, or (tests, where jsdom files cannot cross into fetch) `{ name, size, nodeId }` as JSON. */
  async function upload(form: { get(name: string): unknown }): Promise<Result> {
    const entry = form.get("file") as { name: string; size: number } | string | null;
    if (entry === null || typeof entry === "string")
      fail("invalid_input", 'Send exactly one file in the field "file".');
    const nodeId = form.get("nodeId");
    if (typeof nodeId === "string" && nodeId) checkFilePlace(nodeId);
    if (entry.size > 200 * 1024 * 1024) {
      fail(
        "too_large",
        "That file is larger than 200 MB.",
        "Split it, or export a smaller version.",
      );
    }
    const type = TYPES.find(([re]) => re.test(entry.name))?.[1];
    if (!type) {
      fail(
        "unsupported_type",
        `That is not a file type the app can read. Use ${UPLOAD_TYPES_WORDS}.`,
        "Export the document as a PDF and upload that.",
      );
    }
    const at = iso();
    const f: SourceFile = {
      id: newId("file"),
      userId: user.id,
      nodeId: typeof nodeId === "string" && nodeId ? nodeId : null,
      originalName: entry.name.replace(/[/\\:*?"<>|]/g, "_"),
      sha256: Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
      bytes: Math.max(1, entry.size),
      type,
      status: "converting",
      errorCode: null,
      errorMessage: null,
      pageCount: null,
      uploadedBy: { type: "user", userId: user.id },
      claimedBy: null,
      claimedAt: null,
      createdAt: at,
      updatedAt: at,
      trashedAt: null,
      conversionNotes: [],
    };
    files.unshift(f);
    tick();
    return ok({ file: f }, 201);
  }

  function filesRoute(
    method: string,
    path: string,
    query: URLSearchParams,
    payload: unknown,
  ): Result | undefined {
    if (path === "/files" && method === "GET") {
      tick();
      const nodeId = query.get("nodeId");
      if (nodeId) needNode(nodeId);
      const inbox = query.get("inbox") === "true";
      const trashed = query.get("trashed") === "true";
      const status = query.get("status");
      const items = files.filter(
        (f) =>
          (trashed ? !!f.trashedAt : !f.trashedAt) &&
          (inbox
            ? f.nodeId === null && f.status !== "filed"
            : nodeId
              ? f.nodeId === nodeId
              : true) &&
          (!status || f.status === status),
      );
      return ok({ items, nextCursor: null });
    }
    if (path === "/converter/status" && method === "GET") {
      return ok({
        converter: {
          state: "online",
          lastSeenAt: iso(),
          ageSeconds: 2,
          queued: 0,
          processing: files.filter((f) => f.status === "converting").length,
          heartbeat: null,
        },
      });
    }
    const m = path.match(/^\/files\/([^/]+)(?:\/(retry|file|trash|restore|pages|original))?$/);
    if (m) {
      tick();
      const f = needFile(m[1] as string);
      const action = m[2];
      if (!action && method === "GET") return ok({ file: f });
      if (!action && method === "PATCH") {
        needLiveFile(f.id, "renamed");
        const name = (payload as { originalName?: string } | undefined)?.originalName?.trim();
        if (!name)
          fail("invalid_input", "originalName: give the new name.", "Send { originalName }.", {
            originalName: "Lecture 7 slides.pptx",
          });
        f.originalName = name.replace(/[/\\:*?"<>|]/g, "_");
        f.updatedAt = iso();
        return ok({ file: f });
      }
      if (!action && method === "DELETE") {
        if (!f.trashedAt)
          fail(
            "conflict",
            "Only a file in the trash can be deleted for good.",
            "Move it to the trash first.",
          );
        files = files.filter((x) => x.id !== f.id);
        const gone = new Set(pagesOfFile(f.id).map((p) => p.id));
        pages = pages.filter((p) => p.fileId !== f.id);
        transcripts = transcripts.filter((t) => !gone.has(t.pageId));
        return noContent();
      }
      if (action === "pages" && method === "GET") return ok({ items: pagesOfFile(f.id) });
      if (action === "retry" && method === "POST") {
        needLiveFile(f.id, "retried");
        if (f.status !== "failed" && f.status !== "uploaded") {
          fail("conflict", `Only a failed file can be retried; this one is ${f.status}.`);
        }
        f.status = "converting";
        f.errorCode = null;
        f.errorMessage = null;
        f.createdAt = iso();
        f.updatedAt = iso();
        // a retried file converts for real this time, whatever its name says
        f.originalName = f.originalName.replace(/corrupt|encrypted|pages/gi, "retried");
        tick();
        return ok({ file: f });
      }
      if (action === "file" && method === "POST") {
        needLiveFile(f.id, "filed");
        const nodeId = (payload as { nodeId?: string | null } | undefined)?.nodeId ?? null;
        if (nodeId !== null) checkFilePlace(nodeId);
        f.nodeId = nodeId;
        recompute(f);
        f.updatedAt = iso();
        return ok({ file: f });
      }
      if (action === "trash" && method === "POST") {
        f.trashedAt ??= iso();
        return ok({ file: f });
      }
      if (action === "restore" && method === "POST") {
        f.trashedAt = null;
        return ok({ file: f });
      }
    }
    const pm = path.match(
      /^\/pages\/([^/]+)\/transcript(?:\/(review|revisions)(?:\/(\d+)\/restore)?)?$/,
    );
    if (pm) {
      const page = pages.find((p) => p.id === pm[1]);
      if (!page) fail("not_found", "That page does not exist.");
      const history = transcripts
        .filter((t) => t.pageId === page.id)
        .sort((a, b) => b.revision - a.revision);
      if (!pm[2] && method === "GET") return ok({ transcript: history[0] ?? null });
      if (pm[2] === "revisions" && !pm[3] && method === "GET")
        return ok({ items: history, nextCursor: null });
      if (pm[2] === "review" && method === "POST") {
        const t = history[0];
        if (!t) fail("not_found", "This page has no transcript yet.");
        const reviewed = (payload as { reviewed?: boolean } | undefined)?.reviewed ?? true;
        t.reviewStatus = reviewed ? "reviewed" : "unverified";
        t.reviewedAt = reviewed ? iso() : null;
        return ok({ transcript: t });
      }
      if (pm[2] === "revisions" && pm[3] && method === "POST") {
        const from = history.find((t) => t.revision === Number(pm[3]));
        if (!from) fail("not_found", "That revision does not exist.");
        if (history[0]?.revision === from.revision)
          fail("conflict", "That is already the current revision.");
        const next: Transcript = {
          ...structuredClone(from),
          id: newId("transcript"),
          revision: (history[0]?.revision ?? 0) + 1,
          author: { type: "user", userId: user.id },
          reviewStatus: "unverified",
          reviewedAt: null,
          createdAt: iso(),
        };
        transcripts.push(next);
        page.transcriptId = next.id;
        const f = fileById(page.fileId);
        if (f) recompute(f);
        return ok({ transcript: next }, 201);
      }
    }
    if (path === "/activity" && method === "GET") {
      return ok({ items: [...activity].sort((a, b) => b.id - a.id), nextCursor: null });
    }
    return undefined;
  }

  type Json = unknown;
  type Result = { status: number; json?: Json; headers?: Record<string, string> };
  const ok = (json: Json, status = 200): Result => ({ status, json });
  const noContent = (): Result => ({ status: 204 });

  /** A node, or one of its ancestors, is in the trash. */
  const outOfSight = (n: LibraryNode) => !!n.trashedAt || ancestorsOf(n).some((a) => !!a.trashedAt);

  function referenceView(r: MockReference): SavedReference {
    return {
      id: r.id,
      title: r.title,
      url: r.url,
      note: r.note,
      kind: r.kind,
      source: referenceSourceOf(r.url),
      favourite: r.favourite,
      places: r.nodeIds.flatMap((id) => {
        const n = byId(id);
        if (!n) return [];
        const linked = withLinks(n);
        const course = [...ancestorsOf(n), n].find((a) => a.kind === "course");
        return [
          {
            nodeId: n.id,
            name: n.name,
            kind: n.kind,
            path: linked.path,
            courseId: course?.id ?? null,
            courseName: course?.name ?? null,
            trashed: outOfSight(n),
          },
        ];
      }),
      createdBy: { type: "user", userId: user.id },
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  function checkPlaces(nodeIds: readonly string[]): string[] {
    const unique = [...new Set(nodeIds)];
    for (const id of unique) {
      const n = byId(id);
      if (!n) fail("not_found", `No such library item: ${id}.`);
      if (!["course", "folder", "lecture", "document"].includes(n.kind))
        fail(
          "invalid_input",
          `"${n.name}" is a ${n.kind}.`,
          "Tie it to a course, folder, lecture or document.",
        );
      if (outOfSight(n)) fail("invalid_input", `"${n.name}" is in the trash.`, "Restore it first.");
    }
    return unique;
  }

  function referenceRoute(
    method: string,
    path: string,
    query: URLSearchParams,
    payload: unknown,
  ): Result | undefined {
    if (path === "/references" && method === "GET") {
      const nodeId = query.get("nodeId");
      const scope = nodeId
        ? new Set(
            [nodeId, ...descendantsOf(nodeId).map((n) => n.id)].filter((id) => {
              const n = byId(id);
              return n && !outOfSight(n);
            }),
          )
        : null;
      const items = references
        .filter((r) => !scope || r.nodeIds.some((id) => scope.has(id)))
        .sort((a, b) => Number(b.favourite) - Number(a.favourite) || (a.id < b.id ? 1 : -1))
        .map(referenceView);
      return ok({ items, nextCursor: null });
    }
    if (path === "/references" && method === "POST") {
      const input = body(CreateReferenceInput, payload);
      const now = iso();
      const r: MockReference = {
        id: newId("reference"),
        title: input.title,
        url: input.url,
        note: input.note ?? "",
        kind: input.kind ?? null,
        favourite: input.favourite ?? false,
        nodeIds: checkPlaces(input.nodeIds ?? []),
        createdAt: now,
        updatedAt: now,
      };
      references.push(r);
      return ok({ reference: referenceView(r) }, 201);
    }
    const used = path.match(/^\/references\/([^/]+)\/used-in$/);
    if (used && method === "GET") {
      if (!references.some((x) => x.id === used[1])) fail("not_found", "No such reference.");
      // The mock's study material carries no outside references.
      return ok({ items: [] });
    }
    const m = path.match(/^\/references\/([^/]+)$/);
    if (!m) return undefined;
    const r = references.find((x) => x.id === m[1]);
    if (!r) fail("not_found", "No such reference.");
    if (method === "GET") return ok({ reference: referenceView(r) });
    if (method === "PATCH") {
      const input = body(UpdateReferenceInput, payload);
      if (input.title !== undefined) r.title = input.title;
      if (input.url !== undefined) r.url = input.url;
      if (input.note !== undefined) r.note = input.note;
      if (input.kind !== undefined) r.kind = input.kind;
      if (input.favourite !== undefined) r.favourite = input.favourite;
      if (input.nodeIds !== undefined) r.nodeIds = checkPlaces(input.nodeIds);
      r.updatedAt = iso();
      return ok({ reference: referenceView(r) });
    }
    if (method === "DELETE") {
      references = references.filter((x) => x.id !== r.id);
      return noContent();
    }
    return undefined;
  }

  // ---- requests (her side: leave, edit, cancel, reopen, read) ---------------------------------

  /** What became of each attached file, as the server says it. */
  function attachmentsOf(r: MockRequest): RequestAttachment[] {
    return r.attachments.map(({ fileId, name }) => {
      const f = fileById(fileId);
      if (!f)
        return {
          fileId,
          name,
          state: "deleted",
          type: null,
          bytes: null,
          pageCount: null,
          status: null,
          nodeId: null,
        };
      return {
        fileId,
        name: f.originalName,
        state: f.trashedAt ? "trashed" : "available",
        type: f.type,
        bytes: f.bytes,
        pageCount: f.pageCount,
        status: f.status,
        nodeId: f.nodeId,
      };
    });
  }

  /** The library node a target lives under (or is), when there is one. */
  function requestNode(r: Pick<StudyRequest, "target">): LibraryNode | undefined {
    const t = r.target;
    if (t.type === "node") return byId(t.nodeId);
    if (t.type === "source") {
      const f = fileById(t.fileId);
      return f?.nodeId ? byId(f.nodeId) : undefined;
    }
    return undefined;
  }

  function requestContext(r: MockRequest): StudyRequestContext {
    const t = r.target;
    if (t.type === "library")
      return { name: "Library", path: "", preview: null, nodeId: null, note: null };
    const node = requestNode(r);
    const file = t.type === "source" ? fileById(t.fileId) : undefined;
    return {
      name: file?.originalName ?? (t.type === "node" ? (node?.name ?? null) : null),
      path: node ? withLinks(node).path : null,
      preview: null,
      nodeId: node?.id ?? null,
      note: null,
    };
  }

  const requestView = (r: MockRequest) => ({
    ...r,
    attachments: attachmentsOf(r),
    context: requestContext(r),
  });

  /** Where uploads attached to a request go, by the server's rule (nearest lecture, else Sources). */
  function requestPlace(node: LibraryNode | undefined): string | null {
    if (!node) return null;
    let folder: string | null = null;
    for (const n of [node, ...ancestorsOf(node).reverse()]) {
      if (n.kind === "lecture") return n.id;
      if (n.kind === "folder") folder ??= n.id;
      if (n.kind === "section") {
        if (n.section === "sources") return folder ?? n.id;
        const sources = nodes.find(
          (x) => x.parentId === n.parentId && x.kind === "section" && x.section === "sources",
        );
        return sources?.id ?? null;
      }
      if (n.kind === "course") {
        const sources = nodes.find(
          (x) => x.parentId === n.id && x.kind === "section" && x.section === "sources",
        );
        return sources?.id ?? null;
      }
    }
    return null;
  }

  function needRequest(id: string): MockRequest {
    const r = requests.find((x) => x.id === id);
    if (!r) fail("not_found", "No such request.", "List requests with GET /api/requests.");
    return r;
  }

  function moveRequest(r: MockRequest, action: RequestAction): RequestStatus {
    const check = canTransition(r.status, action, "user");
    if (!check.ok)
      fail(check.reason === "actor" ? "forbidden" : "conflict", check.message, check.hint);
    return check.to;
  }

  function requestsRoute(
    method: string,
    path: string,
    query: URLSearchParams,
    payload: unknown,
  ): Result | undefined {
    if (!path.startsWith("/requests")) return undefined;
    tick();
    if (path === "/requests/counts" && method === "GET") {
      const counts = { waiting: 0, in_progress: 0, done: 0, declined: 0, cancelled: 0 };
      for (const r of requests) counts[r.status]++;
      return ok({ counts: { ...counts, open: counts.waiting + counts.in_progress } });
    }
    if (path === "/requests" && method === "GET") {
      const wanted = (query.get("status") ?? "waiting,in_progress,done,declined").split(",");
      const limit = Number(query.get("limit") ?? 50);
      let items = requests.filter((r) => wanted.includes(r.status));
      if (query.get("order") === "oldest") items = [...items].reverse();
      return ok({ items: items.slice(0, limit).map(requestView), nextCursor: null });
    }
    if (path === "/requests" && method === "POST") {
      const input = body(CreateRequestInput, payload);
      const t = input.target;
      if (t.type === "node") needLive(t.nodeId);
      if (t.type === "source") needLiveFile(t.fileId, "asked about");
      const attached = (input.attachments ?? []).map((fileId) => {
        const f = fileById(fileId);
        if (!f)
          fail(
            "not_found",
            `No such file to attach: ${fileId}.`,
            'Upload it first (POST /api/uploads), then send the "id" of the file it returns.',
          );
        if (f.trashedAt)
          fail(
            "conflict",
            `${f.originalName} is in the trash, so it cannot be attached.`,
            "Restore it first, or attach another file.",
          );
        return f;
      });
      // Her uploads still in the inbox are filed where the request is about.
      const place = requestPlace(requestNode({ target: t }));
      if (place) {
        for (const f of attached) {
          if (f.nodeId) continue;
          f.nodeId = place;
          f.updatedAt = iso();
          recompute(f);
        }
      }
      const at = iso();
      const made: MockRequest = {
        id: newId("request"),
        userId: user.id,
        target: t,
        kind: input.kind,
        message: input.message,
        instructions: input.instructions ?? null,
        attachments: attached.map((f) => ({ fileId: f.id, name: f.originalName })),
        documents: (input.documents ?? []).map((nodeId: string) => ({
          nodeId,
          title: "A document",
          kind: "document" as const,
        })),
        status: "waiting",
        createdBy: { type: "user", userId: user.id },
        claimedBy: null,
        claimedAt: null,
        claimExpiresAt: null,
        reply: null,
        reopens: [],
        createdAt: at,
        updatedAt: at,
        closedAt: null,
      };
      requests = [made, ...requests];
      return ok({ request: requestView(made) }, 201);
    }
    const m = path.match(/^\/requests\/([^/]+)(?:\/(cancel|reopen))?$/);
    if (!m) return undefined;
    const r = needRequest(m[1] as string);
    const action = m[2];
    if (!action && method === "GET") return ok({ request: requestView(r) });
    if (!action && method === "PATCH") {
      const input = body(EditRequestInput, payload);
      moveRequest(r, "edit");
      const kind = input.kind ?? r.kind;
      const message = input.message ?? r.message;
      if (kindNeedsMessage(kind) && !message && !r.instructions && r.attachments.length === 0)
        fail("invalid_input", 'A request of kind "other" needs a message.');
      Object.assign(r, { kind, message, updatedAt: iso() });
      return ok({ request: requestView(r) });
    }
    if (action === "cancel" && method === "POST") {
      const to = moveRequest(r, "cancel");
      const at = iso();
      Object.assign(r, { status: to, claimedBy: null, claimedAt: null, claimExpiresAt: null });
      Object.assign(r, { updatedAt: at, closedAt: at });
      return ok({ request: requestView(r) });
    }
    if (action === "reopen" && method === "POST") {
      const previous = r.status as "done" | "declined";
      const to = moveRequest(r, "reopen");
      const note = ((payload as { note?: string } | undefined)?.note ?? "").trim();
      r.reopens = [
        ...r.reopens,
        { at: iso(), note, previousStatus: previous, previousReply: r.reply },
      ];
      Object.assign(r, { status: to, updatedAt: iso(), closedAt: null });
      return ok({ request: requestView(r) });
    }
    return undefined;
  }

  function route(method: string, path: string, query: URLSearchParams, payload: unknown): Result {
    if (method === "POST" && path === "/auth/login") {
      const input = body(LoginInput, payload);
      if (now() < lockedUntil) {
        const retryAfter = Math.ceil((lockedUntil - now()) / 1000);
        throw new Fail({
          code: "rate_limited",
          message: "Too many sign-in attempts.",
          hint: "Wait a little before trying again.",
          retryAfter,
        });
      }
      if (input.username !== MOCK_USERNAME || input.password !== password) {
        failedLogins++;
        if (failedLogins >= 5) {
          failedLogins = 0;
          lockedUntil = now() + 30_000;
          throw new Fail({
            code: "rate_limited",
            message: "Too many sign-in attempts.",
            hint: "Wait a little before trying again.",
            retryAfter: 30,
          });
        }
        fail("unauthenticated", "Wrong username or password.");
      }
      failedLogins = 0;
      signedIn = true;
      return ok({ user });
    }

    if (!signedIn) fail("unauthenticated", "Sign in to continue.");

    if (method === "POST" && path === "/auth/logout") {
      signedIn = false;
      return noContent();
    }
    if (method === "POST" && path === "/auth/logout-all") {
      signedIn = false;
      return noContent();
    }
    if (method === "GET" && path === "/me") return ok({ user });
    // Her background photos: the list only. Adding one is handled in `handle` (its body is the picture).
    if (method === "GET" && path === "/me/backgrounds") return ok({ photos: backgroundPhotos });
    if (method === "DELETE" && path === "/me/backgrounds") {
      backgroundPhotos = [];
      return ok({ photos: backgroundPhotos });
    }
    const photo = /^\/me\/backgrounds\/([^/]+)$/.exec(path);
    if (photo && method === "DELETE") {
      if (!backgroundPhotos.some((p) => p.id === photo[1])) {
        fail("not_found", "That background photo is not here.");
      }
      backgroundPhotos = backgroundPhotos.filter((p) => p.id !== photo[1]);
      return ok({ photos: backgroundPhotos });
    }
    // The calendar in the mock: no exams and no study days, so the page shows its empty month.
    if (method === "GET" && path.startsWith("/calendar")) {
      const today = new Date().toISOString().slice(0, 10);
      return ok({ from: today, to: today, today, exams: [], days: [], streak: 0 });
    }
    // Push notifications for updates need keys a real server holds: the mock has none, so the switch stays hidden.
    if (path === "/push" && method === "GET") {
      return ok({ available: false, publicKey: null });
    }
    if (path === "/notifications" && method === "GET") {
      return ok({
        items: notifications,
        unread: notifications.filter((n) => n.dismissedAt === null).length,
      });
    }
    if (path === "/notifications" && method === "POST") {
      const input = body(CreateNotificationInput, payload);
      const notification: Notification = {
        id: newId("notification"),
        title: input.title,
        body: input.body,
        link: input.link,
        from: "Alex",
        createdAt: new Date().toISOString(),
        dismissedAt: null,
      };
      notifications = [notification, ...notifications];
      return ok({ notification }, 201);
    }
    if (path === "/notifications/clear" && method === "POST") {
      const cleared = notifications.length;
      notifications = [];
      return ok({ cleared });
    }
    const removed = /^\/notifications\/([^/]+)\/clear$/.exec(path);
    if (removed && method === "POST") {
      if (!notifications.some((n) => n.id === removed[1])) {
        return fail("not_found", "No such notification.");
      }
      notifications = notifications.filter((n) => n.id !== removed[1]);
      return ok({ cleared: 1 });
    }
    const dismissed = /^\/notifications\/([^/]+)\/dismiss$/.exec(path);
    if (dismissed && method === "POST") {
      const found = notifications.find((n) => n.id === dismissed[1]);
      if (!found) return fail("not_found", "No such notification.");
      found.dismissedAt ??= new Date().toISOString();
      return ok({ notification: found });
    }
    if (path === "/me/preferences" && method === "GET") {
      return ok({
        preferences: {
          tabOrder: resolveTabOrder(tabOrder),
          instructions,
          tourSeen: true,
          shortcutBadges,
          homePage,
          notificationTimeout,
          backgroundInterval,
        },
      });
    }
    if (path === "/me/preferences" && method === "PATCH") {
      const patch = body(PreferencesPatch, payload);
      if (patch.instructions !== undefined) instructions = patch.instructions;
      if (patch.shortcutBadges !== undefined) shortcutBadges = patch.shortcutBadges;
      if (patch.homePage !== undefined) homePage = patch.homePage;
      if (patch.notificationTimeout !== undefined) notificationTimeout = patch.notificationTimeout;
      if (patch.backgroundInterval !== undefined) backgroundInterval = patch.backgroundInterval;
      if (patch.tabOrder !== undefined) {
        tabOrder = patch.tabOrder === null || patch.tabOrder.length === 0 ? null : patch.tabOrder;
      }
      return ok({
        preferences: {
          tabOrder: resolveTabOrder(tabOrder),
          instructions,
          tourSeen: true,
          shortcutBadges,
          homePage,
          notificationTimeout,
          backgroundInterval,
        },
      });
    }
    if (method === "POST" && path === "/me/password") {
      const input = body(ChangePasswordInput, payload);
      if (input.currentPassword !== password) {
        fail(
          "invalid_input",
          "The current password is not right.",
          "Type the password you sign in with now.",
        );
      }
      password = input.newPassword;
      return noContent();
    }

    {
      const handled = filesRoute(method, path, query, payload);
      if (handled) return handled;
    }

    if (path === "/keys") {
      if (method === "GET") {
        return ok({ items: [...keys].reverse().map((k) => k.key) });
      }
      if (method === "POST") {
        const input = body(CreateApiKeyInput, payload);
        const secret = secretFor(input.scope);
        const key: ApiKey = {
          id: newId("apiKey"),
          userId: user.id,
          name: input.name,
          scope: input.scope,
          preview: secret.slice(0, 12),
          createdAt: iso(),
          lastUsedAt: null,
          revokedAt: null,
        };
        keys.push({ key, secret });
        return ok({ key, secret }, 201);
      }
    }
    const keyMatch = path.match(/^\/keys\/([^/]+)$/);
    if (keyMatch && method === "DELETE") {
      const found = keys.find((k) => k.key.id === keyMatch[1]);
      if (!found) fail("not_found", "That key does not exist.");
      found.key.revokedAt ??= iso();
      return noContent();
    }

    if (path === "/nodes" && method === "GET") {
      const parentId = query.get("parentId");
      if (parentId) needLive(parentId);
      return ok(list(siblings(parentId).map(withLinks)));
    }
    if (path === "/nodes" && method === "POST") {
      const input = body(CreateNodeInput, payload);
      const parent = input.parentId ? needLive(input.parentId) : null;
      checkPlacement({ kind: input.kind }, parent);
      const node: LibraryNode = {
        id: newId("node"),
        userId: user.id,
        parentId: parent?.id ?? null,
        kind: input.kind,
        name: input.name,
        section: null,
        course: input.kind === "course" ? (input.course ?? { code: null }) : null,
        lecture: input.kind === "lecture" ? (input.lecture ?? { number: null, date: null }) : null,
        sortKey: nextSortKey(parent?.id ?? null),
        favourite: false,
        createdAt: iso(),
        updatedAt: iso(),
        trashedAt: null,
      };
      nodes.push(node);
      if (node.kind === "course") {
        COURSE_SECTIONS.forEach(({ section, name }, i) => {
          nodes.push({
            ...node,
            id: newId("node"),
            parentId: node.id,
            kind: "section",
            name,
            section,
            course: null,
            lecture: null,
            sortKey: String(i + 1).padStart(12, "0"),
          });
        });
      }
      touch(node.id);
      return ok({ node: withLinks(node) }, 201);
    }

    if (path === "/files" && method === "GET") {
      const nodeId = query.get("nodeId");
      if (nodeId) needLive(nodeId);
      const inbox = query.get("inbox") === "true";
      const status = query.get("status");
      const items = files.filter(
        (f) =>
          !f.trashedAt &&
          (inbox ? f.nodeId === null : nodeId ? f.nodeId === nodeId : true) &&
          (!status || f.status === status),
      );
      return ok({ items, nextCursor: null });
    }
    const fileMatch = path.match(/^\/files\/([^/]+)$/);
    if (fileMatch && method === "GET") {
      const found = files.find((f) => f.id === fileMatch[1]);
      if (!found) fail("not_found", "That file does not exist.");
      return ok({ file: found });
    }

    if (path === "/trash" && method === "GET") {
      const top = nodes.filter((n) => {
        if (!n.trashedAt) return false;
        const parent = n.parentId ? byId(n.parentId) : undefined;
        return !parent || parent.trashedAt !== n.trashedAt;
      });
      top.sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? ""));
      return ok(list(top.map(withLinks)));
    }
    if (path === "/recents" && method === "GET") {
      const limit = Number(query.get("limit") ?? 10);
      const items = recents
        .map(byId)
        .filter((n): n is LibraryNode => !!n && !n.trashedAt && n.kind !== "section")
        .slice(0, limit);
      return ok(list(items.map(withLinks)));
    }
    if (path === "/favourites" && method === "GET") {
      return ok(list(nodes.filter((n) => n.favourite && !n.trashedAt).map(withLinks)));
    }
    if (path === "/search" && method === "GET") {
      const q = (query.get("q") ?? "").trim().toLowerCase();
      if (!q)
        fail("invalid_input", "Type something to search for.", "Pass a non-empty q parameter.", {
          q: "beta",
        });
      const kindsParam = query.get("kinds");
      const kinds = new Set(
        kindsParam ? kindsParam.split(",") : ["node", "page", "block", "reference"],
      );
      const limit = Number(query.get("limit") ?? 50);
      const items: Array<Record<string, unknown>> = [];
      if (kinds.has("node")) {
        for (const n of nodes) {
          if (n.trashedAt || n.kind === "section" || !n.name.toLowerCase().includes(q)) continue;
          const node = withLinks(n);
          items.push({ kind: "node", node, snippet: node.path });
        }
      }
      if (kinds.has("reference")) {
        const words = q.split(/\s+/).filter(Boolean);
        for (const r of references) {
          const text = `${r.title} ${r.note} ${r.url}`.toLowerCase();
          if (!words.every((w) => text.includes(w))) continue;
          items.push({
            kind: "reference",
            referenceId: r.id,
            title: r.title,
            url: r.url,
            referenceKind: r.kind,
            source: referenceSourceOf(r.url),
            snippet: r.note || r.url,
          });
        }
      }
      if (kinds.has("block")) {
        for (const b of blocks) {
          const owner = byId(b.nodeId);
          if (!owner || owner.trashedAt || !b.text.toLowerCase().includes(q)) continue;
          items.push({
            kind: "block",
            documentId: b.documentId,
            nodeId: b.nodeId,
            documentTitle: b.documentTitle,
            blockId: b.blockId,
            blockType: "paragraph",
            snippet: b.text,
          });
        }
      }
      if (kinds.has("page")) {
        for (const p of pages) {
          const f = fileById(p.fileId);
          const t = currentTranscript(p.id);
          if (!f || f.trashedAt || !t || !t.text.toLowerCase().includes(q)) continue;
          const at = t.text.toLowerCase().indexOf(q);
          items.push({
            kind: "page",
            pageId: p.id,
            pageIndex: p.index,
            fileId: f.id,
            fileName: f.originalName,
            nodeId: f.nodeId,
            transcriptId: t.id,
            snippet: t.text.slice(Math.max(0, at - 30), at + 60).replace(/\n/g, " "),
          });
        }
      }
      return ok({ items: items.slice(0, limit), nextCursor: null });
    }

    const refs = referenceRoute(method, path, query, payload);
    if (refs) return refs;

    const asked = requestsRoute(method, path, query, payload);
    if (asked) return asked;

    const nodeMatch = path.match(/^\/nodes\/([^/]+)(?:\/(move|duplicate|trash|restore))?$/);
    if (nodeMatch) {
      const id = nodeMatch[1] as string;
      const action = nodeMatch[2];
      const node = needNode(id);

      if (!action && method === "GET") {
        if (!node.trashedAt) touch(id);
        return ok({ node: withLinks(node) });
      }
      if (!action && method === "PATCH") {
        const input = body(UpdateNodeInput, payload);
        if (input.name !== undefined && isFixed(node.kind)) {
          fail(
            "invalid_input",
            "Sections cannot be renamed.",
            "Every course keeps the same five sections.",
          );
        }
        if (node.trashedAt)
          fail("conflict", `"${node.name}" is in the trash.`, "Restore it first.");
        if (input.name !== undefined) node.name = input.name;
        if (input.favourite !== undefined) node.favourite = input.favourite;
        if (input.course !== undefined && node.kind === "course") node.course = input.course;
        if (input.lecture !== undefined && node.kind === "lecture") node.lecture = input.lecture;
        node.updatedAt = iso();
        touch(id);
        return ok({ node: withLinks(node) });
      }
      if (!action && method === "DELETE") {
        if (!node.trashedAt) {
          fail(
            "conflict",
            `"${node.name}" is not in the trash.`,
            "Move it to the trash first; only trashed items can be deleted for good.",
          );
        }
        const doomed = new Set([node.id, ...descendantsOf(node.id).map((n) => n.id)]);
        nodes = nodes.filter((n) => !doomed.has(n.id));
        // Ties to places deleted for good go; the references stay.
        for (const r of references) r.nodeIds = r.nodeIds.filter((id) => !doomed.has(id));
        recents = recents.filter((r) => !doomed.has(r));
        return noContent();
      }
      if (action === "move" && method === "POST") {
        const input = body(MoveNodeInput, payload);
        if (isFixed(node.kind))
          fail(
            "invalid_input",
            "Sections cannot be moved.",
            "Every course keeps the same five sections.",
          );
        needLive(id);
        const parent = input.parentId ? needLive(input.parentId) : null;
        if (
          parent &&
          (parent.id === node.id || descendantsOf(node.id).some((d) => d.id === parent.id))
        ) {
          fail(
            "invalid_input",
            "An item cannot be moved into itself.",
            "Choose a destination outside of it.",
          );
        }
        checkPlacement({ kind: node.kind, height: folderHeight(node) || undefined }, parent);
        const targetParent = parent?.id ?? null;
        const others = siblings(targetParent).filter((n) => n.id !== node.id);
        let index = others.length;
        if (input.afterId === null) index = 0;
        else if (input.afterId) {
          const at = others.findIndex((n) => n.id === input.afterId);
          if (at < 0)
            fail(
              "invalid_input",
              "That sibling is not in the destination.",
              "afterId must be an item inside the new parent.",
            );
          index = at + 1;
        }
        node.parentId = targetParent;
        others.splice(index, 0, node);
        renumber(others);
        node.updatedAt = iso();
        touch(id);
        return ok({ node: withLinks(node) });
      }
      if (action === "duplicate" && method === "POST") {
        if (isFixed(node.kind))
          fail(
            "invalid_input",
            "Sections cannot be duplicated.",
            "Duplicate the items inside it instead.",
          );
        needLive(id);
        const family = siblings(node.parentId);
        const at = family.findIndex((n) => n.id === node.id);
        const copy = cloneTree(node, node.parentId, "", `${node.name} copy`);
        family.splice(at + 1, 0, copy);
        renumber(family);
        return ok({ node: withLinks(copy) }, 201);
      }
      if (action === "trash" && method === "POST") {
        if (isFixed(node.kind))
          fail(
            "invalid_input",
            "Sections cannot be trashed.",
            "Trash the course instead, or the items inside the section.",
          );
        if (node.trashedAt) return ok({ node: withLinks(node) });
        const at = iso();
        const affected = [node, ...descendantsOf(node.id).filter((d) => !d.trashedAt)];
        for (const n of affected) n.trashedAt = at;
        // source files filed here go back to the inbox, never trashed
        const ids = new Set(affected.map((n) => n.id));
        for (const f of files) {
          if (f.nodeId && ids.has(f.nodeId)) {
            f.nodeId = null;
            recompute(f);
          }
        }
        return ok({ node: withLinks(node) });
      }
      if (action === "restore" && method === "POST") {
        if (!node.trashedAt) return ok({ node: withLinks(node) });
        const parent = node.parentId ? byId(node.parentId) : undefined;
        if (parent?.trashedAt) {
          const top = ancestorsOf(node).find((a) => a.trashedAt && a.kind !== "section") ?? parent;
          fail(
            "conflict",
            `"${top.name}" is in the trash, so "${node.name}" has nowhere to go.`,
            `Restore "${top.name}" first.`,
          );
        }
        const batch = node.trashedAt;
        for (const n of [node, ...descendantsOf(node.id)])
          if (n.trashedAt === batch) n.trashedAt = null;
        return ok({ node: withLinks(node) });
      }
    }

    fail("not_found", `No route for ${method} /api${path}.`);
  }

  async function handle(request: Request): Promise<Response> {
    if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));
    const url = new URL(request.url);
    let payload: unknown;
    if (request.method === "POST" && url.pathname === "/api/uploads") {
      try {
        if (!signedIn) fail("unauthenticated", "Sign in to continue.");
        let form: { get(name: string): unknown };
        if ((request.headers.get("content-type") ?? "").includes("json")) {
          const body = (await request.json()) as { name: string; size: number; nodeId?: string };
          form = {
            get: (key) =>
              key === "file"
                ? { name: body.name, size: body.size }
                : key === "nodeId"
                  ? (body.nodeId ?? null)
                  : null,
          };
        } else {
          form = await request.formData();
        }
        const result = await upload(form);
        options.onChange?.(snapshot());
        return new Response(JSON.stringify(result.json), {
          status: result.status,
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        if (error instanceof Fail) return errorResponse(error.error);
        throw error;
      }
    }
    // A background photo: the body is the picture itself, not JSON. The mock keeps only its id.
    if (request.method === "POST" && url.pathname === "/api/me/backgrounds") {
      try {
        if (!signedIn) fail("unauthenticated", "Sign in to continue.");
        const size = (await request.arrayBuffer()).byteLength;
        if (size === 0) fail("invalid_input", "A background must be a JPEG, PNG or WebP picture.");
        if (size > BACKGROUND_MAX_BYTES) {
          fail("too_large", "That photo is too large to keep as a background.");
        }
        if (backgroundPhotos.length >= BACKGROUND_MAX_PHOTOS) {
          fail(
            "conflict",
            `You already have ${BACKGROUND_MAX_PHOTOS} background photos, the most you can keep.`,
            "Remove one in Settings, under Background, to add another.",
          );
        }
        const at = Date.now();
        const added: BackgroundPhoto = { id: newId("backgroundPhoto", at), createdAt: at };
        backgroundPhotos = [...backgroundPhotos, added];
        options.onChange?.(snapshot());
        return new Response(JSON.stringify({ photo: added, photos: backgroundPhotos }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        if (error instanceof Fail) return errorResponse(error.error);
        throw error;
      }
    }
    if (request.method !== "GET" && request.method !== "DELETE") {
      const text = await request.text();
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          return errorResponse({ code: "invalid_input", message: "The body is not valid JSON." });
        }
      }
    }
    try {
      const path = url.pathname.replace(/^\/api/, "");
      const result = route(request.method, path, url.searchParams, payload);
      if (request.method !== "GET") options.onChange?.(snapshot());
      return new Response(result.json === undefined ? null : JSON.stringify(result.json), {
        status: result.status,
        headers: result.json === undefined ? undefined : { "Content-Type": "application/json" },
      });
    } catch (error) {
      if (error instanceof Fail) return errorResponse(error.error);
      throw error;
    }
  }

  function errorResponse(error: ApiError): Response {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (error.retryAfter) headers["Retry-After"] = String(error.retryAfter);
    return new Response(JSON.stringify({ error }), { status: STATUS[error.code] ?? 500, headers });
  }

  function snapshot(): MockSnapshot {
    return structuredClone({
      nodes,
      files,
      pages,
      transcripts,
      blocks,
      activity,
      recents,
      keys,
      signedIn,
      password,
      references,
      tabOrder,
      requests,
      backgroundPhotos,
      backgroundInterval,
    });
  }

  return {
    handle,
    fetch: (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init)),
    snapshot,
    pageInfo: (id: string) => {
      const p = pages.find((x) => x.id === id);
      return p
        ? { index: p.index, width: p.width, height: p.height, handwritten: !p.hasTextLayer }
        : null;
    },
    reset: () => load(),
  };
}

export type MockBackend = ReturnType<typeof createMockBackend>;
