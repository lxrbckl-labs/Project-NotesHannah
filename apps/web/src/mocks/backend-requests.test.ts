import { describe, expect, it } from "vitest";
import { createMockBackend } from "./backend";
import { MOCK_PASSWORD, MOCK_USERNAME } from "./seed";

/** The mock mirrors the request routes the web uses, attachments included (docs/api.md, "Requests"). */
async function signedIn() {
  const backend = createMockBackend();
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await backend.fetch(`http://mock/api${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
    const text = await res.text();
    // biome-ignore lint/suspicious/noExplicitAny: response bodies are inspected loosely in tests
    return { status: res.status, body: (text ? JSON.parse(text) : null) as any };
  };
  await call("POST", "/auth/login", { username: MOCK_USERNAME, password: MOCK_PASSWORD });
  const upload = async (name: string) =>
    (await call("POST", "/uploads", { name, size: 2048 })).body.file.id as string;
  return { backend, call, upload };
}

describe("mock requests", () => {
  it("leaves a request with files, files them under the lecture, and follows them to the trash", async () => {
    const { backend, call, upload } = await signedIn();
    const lecture = backend.snapshot().nodes.find((n) => n.kind === "lecture" && !n.trashedAt);
    if (!lecture) throw new Error("no lecture in the seed");
    const a = await upload("Week 9 slides.pdf");
    const b = await upload("Board.png");

    const twice = await call("POST", "/requests", {
      target: { type: "library" },
      kind: "quiz_me",
      attachments: [a, a],
    });
    expect(twice.status).toBe(400);
    const unknown = await call("POST", "/requests", {
      target: { type: "library" },
      kind: "quiz_me",
      attachments: ["fil_01J9Z8Y7X6W5V4T3S2R1Q0P9N8"],
    });
    expect(unknown.status).toBe(404);

    const made = await call("POST", "/requests", {
      target: { type: "node", nodeId: lecture.id },
      kind: "other",
      message: "",
      attachments: [b, a],
    });
    expect(made.status).toBe(201);
    const request = made.body.request;
    expect(request.attachments.map((x: { fileId: string }) => x.fileId)).toEqual([b, a]);
    expect(request.attachments[0]).toMatchObject({
      name: "Board.png",
      state: "available",
      type: "png",
      nodeId: lecture.id,
    });
    expect((await call("GET", `/files/${a}`)).body.file.nodeId).toBe(lecture.id);

    await call("POST", `/files/${a}/trash`);
    const got = await call("GET", `/requests/${request.id}`);
    expect(got.body.request.attachments[1].state).toBe("trashed");
    await call("DELETE", `/files/${a}`);
    const listed = await call("GET", "/requests");
    expect(listed.body.items[0].attachments[1]).toMatchObject({
      state: "deleted",
      name: "Week 9 slides.pdf",
      type: null,
    });
    expect((await call("GET", "/requests/counts")).body.counts).toMatchObject({
      waiting: 1,
      open: 1,
    });
    const cancelled = await call("POST", `/requests/${request.id}/cancel`);
    expect(cancelled.body.request.status).toBe("cancelled");
  });
});
