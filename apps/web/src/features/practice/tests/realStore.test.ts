import { expect, test } from "vitest";
import type { AppHttp } from "../../../lib/api";
import { createRealPracticeStore } from "../../mounts/practiceStore";

const RESULT = {
  correct: false,
  score: 0,
  points: 0,
  maxPoints: 1,
  selfGraded: false,
  malformed: false,
  feedback: [{ label: "Answer", correct: false, code: "gave_up", message: "x" }],
  correctAnswer: { text: "Right", data: { type: "multiple_choice", optionId: "a" } },
};

function fakeHttp(routes: Record<string, unknown>) {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const answer = (method: string) => async (path: string, body?: unknown) => {
    calls.push({ method, path, body });
    return routes[`${method} ${path}`] as never;
  };
  const http: AppHttp = {
    get: answer("GET"),
    post: answer("POST"),
    patch: answer("PATCH"),
    put: answer("PUT"),
    del: answer("DELETE"),
  };
  return { http, calls };
}

test("the real store gives up, saves and lists saved questions over the server's routes", async () => {
  const { http, calls } = fakeHttp({
    "POST /practice/sessions/prs_1/give-up": {
      result: RESULT,
      reveal: { type: "multiple_choice", explanation: "Because." },
      citations: [],
      generalKnowledge: false,
    },
    "GET /practice/saved": {
      items: [
        {
          questionId: "qst_1",
          type: "fill_blank",
          savedAt: "2026-12-15T10:00:00.000Z",
          question: {
            id: "qst_1",
            type: "fill_blank",
            text: "A {{1}} blocker",
            tags: ["x"],
            nodeIds: [],
          },
        },
      ],
    },
  });
  const store = createRealPracticeStore(http);
  const out = await store.giveUp("prs_1", 2, 1500);
  expect(calls[0]).toEqual({
    method: "POST",
    path: "/practice/sessions/prs_1/give-up",
    body: { position: 2, timeTakenMs: 1500 },
  });
  expect(out).toMatchObject({ index: 2, explanation: "Because.", result: { correct: false } });

  const saved = await store.listSaved();
  expect(saved).toEqual([
    {
      questionId: "qst_1",
      type: "fill_blank",
      promptText: expect.stringContaining("blocker"),
      tags: ["x"],
      origin: "Library",
      savedAt: "2026-12-15T10:00:00.000Z",
    },
  ]);
  expect(saved[0]?.promptText).not.toContain("{{1}}");

  await store.setSaved("qst_1", true);
  await store.setSaved("qst_1", false);
  expect(calls.slice(-2).map((c) => `${c.method} ${c.path}`)).toEqual([
    "PUT /practice/saved/qst_1",
    "DELETE /practice/saved/qst_1",
  ]);
});

test("chosen questions start a session of exactly those, under the name given", async () => {
  const session = {
    id: "prs_9",
    scope: { kind: "questions", questionIds: ["qst_1", "qst_2"] },
    status: "active",
    startedAt: "2026-12-15T10:00:00.000Z",
    finishedAt: null,
    total: 2,
    answered: 0,
    shortfall: 0,
    items: [],
  };
  const { http, calls } = fakeHttp({
    "POST /practice/sessions": { session },
    "GET /practice/sessions/prs_9": { session },
  });
  const store = createRealPracticeStore(http);
  const state = await store.startSession({
    scope: { kind: "all" },
    formats: ["multiple_choice"],
    length: 2,
    questionIds: ["qst_1", "qst_2"],
    label: "Saved questions",
  });
  expect(calls[0]?.body).toEqual({
    scope: { kind: "questions", questionIds: ["qst_1", "qst_2"] },
    length: 2,
  });
  expect(state.scopeLabel).toBe("Saved questions");
});
