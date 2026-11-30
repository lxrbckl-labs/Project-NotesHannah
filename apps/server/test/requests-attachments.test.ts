import { CreateRequestInput, newId, REQUEST_LIMITS } from "@notes/schema";
import { describe, expect, test } from "vitest";
import { attachmentsText, requestLine } from "../src/mcp/tools/requests.js";
import { composed } from "./composed.support.js";
import { multipart, PDF, PNG, variant } from "./files.support.js";
import { ORIGIN } from "./helpers.js";
import { realSetup } from "./mcp-harness.js";
import { thrown } from "./requests-helpers.js";

/** Files she uploads with a request: attached in order, filed where the request is about, read by agents. */

async function upload(c: ReturnType<typeof composed>, name: string, data: Buffer = PDF) {
  const bytes = variant(data, `${name}${Math.random()}`);
  return c.services.files.upload(c.she, {
    body: (async function* () {
      yield bytes;
    })(),
    name,
  });
}

describe("attaching files to a request", () => {
  test("keeps them in order with their state, and files inbox uploads under the target's lecture", async () => {
    const c = composed();
    const { lecture } = c.spine();
    const a = await upload(c, "Lecture 9 slides.pdf");
    const b = await upload(c, "whiteboard.png", PNG);
    expect(a.nodeId).toBeNull();
    const made = c.services.requests.create(c.she, {
      target: { type: "node", nodeId: lecture.id },
      kind: "other",
      message: "Make a study guide from these",
      attachments: [b.id, a.id],
    });
    expect(made.attachments.map((x) => x.fileId)).toEqual([b.id, a.id]);
    expect(made.attachments[0]).toMatchObject({
      name: "whiteboard.png",
      state: "available",
      type: "png",
      nodeId: lecture.id,
    });
    expect(made.attachments[1]).toMatchObject({ name: "Lecture 9 slides.pdf", type: "pdf" });
    expect(made.attachments[1]?.bytes).toBeGreaterThan(0);
    // Filed through the files domain, so the move is on record like any filing.
    expect(c.services.files.getFile(c.alice, a.id).nodeId).toBe(lecture.id);
    expect(c.changes().some((e) => e.action === "file.filed" && e.objectIds.includes(a.id))).toBe(
      true,
    );
    // The agent sees the same list, with page counts once converted.
    for (const jobId of c.converter.pending())
      c.converter.succeed(jobId, { pages: 3, type: "pdf" });
    c.services.files.processQueue();
    const seen = c.services.requests.get(c.bot, made.id);
    expect(seen.attachments.find((x) => x.fileId === a.id)).toMatchObject({
      pageCount: 3,
      status: "converted",
    });
  });

  test("files them under the course's Sources for a study guide, and leaves library requests in the inbox", async () => {
    const c = composed();
    const { sections, lecture } = c.spine();
    const doc = c.services.library.create(c.alice, {
      parentId: sections.study_guides as string,
      kind: "folder",
      name: "Exam 2",
    });
    const forFolder = await upload(c, "a.pdf");
    c.services.requests.create(c.she, {
      target: { type: "node", nodeId: doc.id },
      kind: "summarise",
      message: "",
      attachments: [forFolder.id],
    });
    expect(c.services.files.getFile(c.alice, forFolder.id).nodeId).toBe(sections.sources);

    const forLibrary = await upload(c, "b.pdf");
    c.services.requests.create(c.she, {
      target: { type: "library" },
      kind: "make_questions",
      message: "",
      attachments: [forLibrary.id],
    });
    expect(c.services.files.getFile(c.alice, forLibrary.id).nodeId).toBeNull();

    // A file she had already filed elsewhere stays where she put it.
    const filed = await upload(c, "c.pdf");
    c.services.files.fileUnder(c.she, filed.id, sections.sources as string);
    c.services.requests.create(c.she, {
      target: { type: "node", nodeId: lecture.id },
      kind: "expand",
      message: "",
      attachments: [filed.id],
    });
    expect(c.services.files.getFile(c.alice, filed.id).nodeId).toBe(sections.sources);
  });

  test("refuses files that are not hers, do not exist or are in the trash, and leaves nothing behind", async () => {
    const c = composed();
    const mine = await upload(c, "mine.pdf");
    const bobs = await c.services.files.upload(c.bobUser, {
      body: (async function* () {
        yield variant(PDF, "bob");
      })(),
      name: "bob.pdf",
    });
    const library = { type: "library" } as const;
    const theirs = thrown(() =>
      c.services.requests.create(c.she, {
        target: library,
        kind: "quiz_me",
        message: "",
        attachments: [mine.id, bobs.id],
      }),
    );
    expect(theirs.code).toBe("not_found");
    expect(theirs.message).toContain(bobs.id);
    expect(
      thrown(() =>
        c.services.requests.create(c.she, {
          target: library,
          kind: "quiz_me",
          message: "",
          attachments: [newId("file")],
        }),
      ).code,
    ).toBe("not_found");
    c.services.files.trash(c.she, mine.id);
    const trashed = thrown(() =>
      c.services.requests.create(c.she, {
        target: library,
        kind: "quiz_me",
        message: "",
        attachments: [mine.id],
      }),
    );
    expect(trashed.code).toBe("conflict");
    expect(trashed.message).toMatch(/in the trash/);
    expect(c.services.requests.counts(c.she).open).toBe(0);
  });

  test("validates the list: at most twenty, each once, and files can stand in for the message", () => {
    const target = { type: "library" } as const;
    const ids = Array.from({ length: REQUEST_LIMITS.attachments + 1 }, () => newId("file"));
    expect(
      CreateRequestInput.safeParse({ target, kind: "quiz_me", attachments: ids }).success,
    ).toBe(false);
    const one = newId("file");
    const twice = CreateRequestInput.safeParse({
      target,
      kind: "quiz_me",
      attachments: [one, one],
    });
    expect(twice.success).toBe(false);
    expect(twice.error?.issues[0]?.message).toMatch(/only once/);
    // "other" with files and no words is fine: the files are the request. Without files it is not.
    expect(
      CreateRequestInput.safeParse({ target, kind: "other", attachments: [one] }).success,
    ).toBe(true);
    expect(CreateRequestInput.safeParse({ target, kind: "other", attachments: [] }).success).toBe(
      false,
    );
    expect(
      CreateRequestInput.safeParse({ target, kind: "other", attachments: ["nope"] }).success,
    ).toBe(false);
  });

  test("survives an attachment going to the trash or being deleted for good", async () => {
    const c = composed();
    const { lecture } = c.spine();
    const a = await upload(c, "keep.pdf");
    const b = await upload(c, "gone.pdf");
    const made = c.services.requests.create(c.she, {
      target: { type: "node", nodeId: lecture.id },
      kind: "other",
      message: "",
      attachments: [a.id, b.id],
    });
    c.services.files.trash(c.she, b.id);
    // The request is not hidden: only its own target hides it.
    expect(c.services.requests.list(c.she).items.map((r) => r.id)).toEqual([made.id]);
    expect(c.services.requests.get(c.she, made.id).attachments[1]).toMatchObject({
      state: "trashed",
      name: "gone.pdf",
    });
    c.services.files.permanentDelete(c.she, b.id);
    const after = c.services.requests.get(c.bot, made.id);
    expect(after.status).toBe("waiting");
    expect(after.attachments[1]).toEqual({
      fileId: b.id,
      name: "gone.pdf",
      state: "deleted",
      type: null,
      bytes: null,
      pageCount: null,
      status: null,
      nodeId: null,
    });
    expect(attachmentsText(after)).toContain(`${b.id} "gone.pdf" (deleted for good: skip it)`);
    // The agent can still claim and answer it.
    c.services.requests.claim(c.bot, made.id);
    expect(c.services.requests.complete(c.bot, made.id, { reply: "Done.", links: [] }).status).toBe(
      "done",
    );
  });

  test("lets her edit a request with files to an empty message, and counts attached pages as sources", async () => {
    const c = composed();
    const { lecture } = c.spine();
    const a = await upload(c, "doses.pdf");
    const made = c.services.requests.create(c.she, {
      target: { type: "node", nodeId: lecture.id },
      kind: "other",
      message: "Study guide please",
      attachments: [a.id],
    });
    expect(c.services.requests.edit(c.she, made.id, { message: "" }).message).toBe("");
    // A converted page of the attachment holds a dose; a reply that states it is not unsourced.
    for (const jobId of c.converter.pending())
      c.converter.succeed(jobId, { pages: 1, type: "pdf" });
    c.services.files.processQueue();
    const page = c.services.files.listPages(c.alice, a.id)[0];
    if (!page) throw new Error("no page");
    c.services.files.claim(c.bot, a.id);
    c.services.files.saveTranscript(c.bot, {
      pageId: page.id,
      text: "Metoprolol 25 mg twice daily",
      flags: [{ kind: "dose", quote: "25 mg" }],
    });
    c.services.requests.claim(c.bot, made.id);
    const done = c.services.requests.complete(c.bot, made.id, {
      reply: "Wrote the guide: metoprolol 25 mg twice daily.",
      links: [],
    });
    expect(done.reply?.unsourcedFigures).toBe(false);
  });
});

describe("attachments over HTTP and MCP", () => {
  test("she uploads two files, leaves a request with them, and the agent is told to read them", async () => {
    const s = await realSetup();
    await s.user("hannah");
    const { cookies } = await s.t.signIn("hannah", "correct horse battery");
    const a = await s.agent("hannah");
    const term = (
      await a.ok("edit_library", { action: "create", parentId: null, kind: "term", name: "Fall" })
    ).structured.node as { id: string };
    const course = await a.ok("edit_library", {
      action: "create",
      parentId: term.id,
      kind: "course",
      name: "Pharmacology II",
    });
    const lecturesId = (course.structured.sections as Array<{ id: string; name: string }>).find(
      (x) => x.name === "Lectures",
    )?.id as string;
    const lecture = (
      await a.ok("edit_library", {
        action: "create",
        parentId: lecturesId,
        kind: "lecture",
        name: "Beta blockers",
      })
    ).structured.node as { id: string };

    const cookie = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    async function browserUpload(name: string, data: Buffer) {
      const m = multipart([{ name: "file", filename: name, data: variant(data, name) }]);
      const res = await s.app.request("/api/uploads", {
        method: "POST",
        headers: { cookie, origin: ORIGIN, "content-type": m.contentType },
        body: m.body,
      });
      expect(res.status).toBe(201);
      return ((await res.json()) as { file: { id: string } }).file.id;
    }
    const slides = await browserUpload("Lecture 9.pdf", PDF);
    const photo = await browserUpload("Handout.pdf", PDF);

    // Too many, a made-up one, or a duplicate: refused with a reason.
    const bad = await s.t.request("/api/requests", {
      cookies,
      body: { target: { type: "library" }, kind: "quiz_me", attachments: [slides, slides] },
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("only once");
    const missing = await s.t.request("/api/requests", {
      cookies,
      body: { target: { type: "library" }, kind: "quiz_me", attachments: [newId("file")] },
    });
    expect(missing.status).toBe(404);

    const created = await s.t.request("/api/requests", {
      cookies,
      body: {
        target: { type: "node", nodeId: lecture.id },
        kind: "other",
        message: "",
        attachments: [slides, photo],
      },
    });
    expect(created.status).toBe(201);
    const request = (
      created.body as {
        request: {
          id: string;
          attachments: Array<{ fileId: string; state: string; nodeId: string }>;
        };
      }
    ).request;
    expect(request.attachments.map((x) => [x.fileId, x.state, x.nodeId])).toEqual([
      [slides, "available", lecture.id],
      [photo, "available", lecture.id],
    ]);
    const got = await s.t.request(`/api/requests/${request.id}`, { cookies });
    expect((got.body as { request: { attachments: unknown[] } }).request.attachments).toHaveLength(
      2,
    );
    const listed = await s.t.request("/api/requests", { cookies });
    expect(
      (listed.body as { items: Array<{ attachments: unknown[] }> }).items[0]?.attachments,
    ).toHaveLength(2);

    // Over MCP: still converting, then converted with pages.
    const before = await a.ok("requests", { action: "list" });
    expect(before.text).toContain(
      `She attached 2 files: ${slides} "Lecture 9.pdf" (pdf, still converting)`,
    );
    expect(before.text).toContain('get_item {"id":"fil_…","text":true}');
    expect(before.text).toContain("source_files");
    expect(before.text).toContain("the files are the request");
    s.convertAll(2);
    const claimed = await a.ok("requests", { action: "claim", requestId: request.id });
    expect(claimed.text).toContain(`${slides} "Lecture 9.pdf" (pdf, 2 pages, converted)`);
    expect(claimed.text).toContain(`${photo} "Handout.pdf" (pdf, 2 pages, converted)`);
    expect(claimed.text).not.toContain("still converting");
    const item = claimed.structured.request as { attachments: Array<{ fileId: string }> };
    expect(item.attachments.map((x) => x.fileId)).toEqual([slides, photo]);
    // The file reads like any other source file.
    const file = await a.ok("get_item", { id: slides, text: true });
    expect(file.text).toContain("Lecture 9.pdf");
    expect(requestLine((got.body as { request: never }).request)).toContain("She attached 2 files");
  });
});
