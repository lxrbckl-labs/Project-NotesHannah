import { practice } from "@notes/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../src/http/errors.js";
import { ALL_TYPES, type Env, type Json, setupPractice } from "./practice-helpers.js";

let env: Env;
let lec: string[];
let cite: ReturnType<Env["addPage"]>["cite"];

beforeEach(() => {
  env = setupPractice();
  lec = env.spine().lectures;
  cite = env.addPage().cite;
});

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e.code;
    throw e;
  }
  return undefined;
};

function make(type: practice.QuestionType, over: Json = {}): string {
  const entry = ALL_TYPES.find(([t]) => t === type) as (typeof ALL_TYPES)[number];
  const res = env.service.createQuestions(env.bot, {
    nodeIds: [lec[0] as string],
    questions: [entry[1](cite, over)],
  });
  return (res.created[0] as Json).id;
}

function startWith(questionIds: string[]) {
  return env.service.startSession(env.she, { scope: { kind: "questions", questionIds } });
}

describe("giving up", () => {
  it("records an incorrect attempt with no answer and returns what answering returns", () => {
    const id = make("multiple_choice");
    const { session, next } = startWith([id]);
    expect(next?.questionId).toBe(id);
    const out = env.service.giveUp(env.she, session.id, 0, 4200);
    expect(out.result).toMatchObject({ correct: false, score: 0, points: 0, malformed: false });
    expect(out.result.feedback[0]?.code).toBe(practice.GAVE_UP_CODE);
    expect(out.result.correctAnswer.data).toEqual({ type: "multiple_choice", optionId: "a" });
    expect(out.reveal.explanation).toContain("EXPLAIN-MC");
    expect(out.citations).toHaveLength(1);
    expect(out.attempt).toMatchObject({ answer: null, gaveUp: true, timeTakenMs: 4200 });
    expect(out.progress).toEqual({ answered: 1, total: 1, finished: true });
    // Every key `/answer` returns is here too.
    const other = make("multiple_choice", { prompt: "Another fictional question?" });
    const s2 = startWith([other]);
    const answered = env.service.submitAnswer(env.she, s2.session.id, {
      answer: { type: "multiple_choice", optionId: "b" },
    });
    expect(Object.keys(out).sort()).toEqual(Object.keys(answered).sort());
    expect(answered.attempt.gaveUp).toBe(false);
  });

  it("counts like a wrong answer: notebook, results, weak areas, history and the item", () => {
    const id = make("multiple_choice");
    const { session } = startWith([id]);
    env.service.giveUp(env.she, session.id, 0);

    const notebook = env.service.notebook(env.she);
    expect(notebook.items.map((i) => i.questionId)).toEqual([id]);
    expect(notebook.items[0]?.reason).toContain("gave up");

    const results = env.service.results(env.she, session.id);
    expect(results.summary).toMatchObject({ answered: 1, correct: 0, incorrect: 1 });
    expect(results.items[0]).toMatchObject({ answered: true, correct: false, gaveUp: true });
    expect(results.items[0]?.answer).toBeNull();

    const weak = env.service.weakAreas(env.she);
    expect(weak.byTag.find((a) => a.key === "beta-blockers")).toMatchObject({
      attempts: 1,
      correct: 0,
    });

    const history = env.service.listAttempts(env.she, id);
    expect(history.items[0]).toMatchObject({ answer: null, gaveUp: true });

    const item = env.service.getItem(env.she, session.id, 0);
    expect(item.answered).toBe(true);
    if (item.answered) expect(item.attempt.gaveUp).toBe(true);

    expect(env.service.getQuestion(env.she, id).stats).toMatchObject({ attempts: 1, correct: 0 });
    expect(env.port.results(env.bot, session.id).items[0]?.gaveUp).toBe(true);
  });

  it("only the current question, once, and never a flashcard or free response", () => {
    const a = make("multiple_choice");
    const b = make("fill_blank");
    const { session, next } = env.service.startSession(env.she, {
      scope: { kind: "questions", questionIds: [a, b] },
      seed: 5,
    });
    const current = next?.position as number;
    const other = current === 0 ? 1 : 0;
    expect(code(() => env.service.giveUp(env.she, session.id, other))).toBe("conflict");
    expect(code(() => env.service.giveUp(env.she, session.id, 7))).toBe("invalid_input");
    env.service.giveUp(env.she, session.id, current);
    expect(code(() => env.service.giveUp(env.she, session.id, current))).toBe("conflict");

    const flash = make("flashcard");
    const free = make("free_response");
    for (const id of [flash, free]) {
      const s = startWith([id]);
      expect(code(() => env.service.giveUp(env.she, s.session.id, 0))).toBe("invalid_input");
    }
  });

  it("works for a calculation and a case, with every part shown", () => {
    const calc = make("calculation");
    const s1 = startWith([calc]);
    const c = env.service.giveUp(env.she, s1.session.id, 0);
    expect(c.result.correctAnswer.text).toMatch(/mg/);
    expect(c.attempt.variantSeed).not.toBeNull();

    const kase = make("case");
    const s2 = startWith([kase]);
    const k = env.service.giveUp(env.she, s2.session.id, 0);
    expect(k.result.correct).toBe(false);
    expect(k.result.parts?.length).toBeGreaterThan(0);
    expect(env.service.notebook(env.she).items.map((i) => i.questionId)).toContain(kase);
  });

  it("over HTTP: hers only, from her browser session", async () => {
    const id = make("multiple_choice");
    const { session } = startWith([id]);
    const path = `/api/practice/sessions/${session.id}/give-up`;
    expect((await env.call(env.bot, "POST", path, { index: 0 })).status).toBe(403);
    expect((await env.call(env.readBot, "POST", path, { index: 0 })).status).toBe(403);
    expect((await env.call(env.bobUser, "POST", path, { index: 0 })).status).toBe(404);
    expect((await env.call(env.she, "POST", path, {})).status).toBe(400);
    expect((await env.call(env.she, "POST", path, { index: 0, position: 0 })).status).toBe(400);
    const res = await env.call(env.she, "POST", path, { index: 0, timeTakenMs: 900 });
    expect(res.status).toBe(200);
    expect(res.body.attempt).toMatchObject({ gaveUp: true, answer: null, timeTakenMs: 900 });
    expect(res.body.result.correct).toBe(false);
    expect((await env.call(env.she, "POST", path, { position: 0 })).status).toBe(409);
    const results = await env.call(env.she, "GET", `/api/practice/sessions/${session.id}/results`);
    expect(results.status).toBe(200);
    expect(results.body.items[0].gaveUp).toBe(true);
    const notebook = await env.call(env.she, "GET", "/api/practice/notebook");
    expect(notebook.body.counts.total).toBe(1);
  });
});

describe("saving a question for later", () => {
  it("saves and removes, twice each without error, newest first", async () => {
    const a = make("multiple_choice");
    const b = make("fill_blank");
    expect((await env.call(env.she, "PUT", `/api/practice/saved/${a}`)).body).toEqual({
      saved: true,
    });
    env.advance(1000);
    expect((await env.call(env.she, "PUT", `/api/practice/saved/${b}`)).status).toBe(200);
    expect((await env.call(env.she, "PUT", `/api/practice/saved/${b}`)).status).toBe(200);

    const list = await env.call(env.she, "GET", "/api/practice/saved");
    expect(list.status).toBe(200);
    expect(list.body.counts.total).toBe(2);
    expect(list.body.items.map((i: Json) => i.questionId)).toEqual([b, a]);
    const first = list.body.items[0];
    expect(first).toMatchObject({ questionId: b, type: "fill_blank" });
    expect(typeof first.savedAt).toBe("string");
    expect(first.question).toMatchObject({ id: b, tags: ["beta-blockers"], nodeIds: [lec[0]] });
    expect(first.question.text).toContain("Lorvanol");

    for (let i = 0; i < 2; i++) {
      const del = await env.call(env.she, "DELETE", `/api/practice/saved/${b}`);
      expect(del.status).toBe(200);
      expect(del.body).toEqual({ saved: false });
    }
    const after = await env.call(env.she, "GET", "/api/practice/saved");
    expect(after.body.items.map((i: Json) => i.questionId)).toEqual([a]);
  });

  it("a served question says whether it is saved, also when the session is resumed", () => {
    const id = make("multiple_choice");
    const { session, next } = startWith([id]);
    expect(next?.saved).toBe(false);
    env.service.setSaved(env.she, id, true);
    expect(env.service.nextQuestion(env.she, session.id).next?.saved).toBe(true);
    expect(env.service.getItem(env.she, session.id, 0).question.saved).toBe(true);
  });

  it("refuses another user's question, an API key and a read-only key", async () => {
    const id = make("multiple_choice");
    expect((await env.call(env.bobUser, "PUT", `/api/practice/saved/${id}`)).status).toBe(404);
    expect((await env.call(env.bobUser, "DELETE", `/api/practice/saved/${id}`)).status).toBe(404);
    expect((await env.call(env.bot, "PUT", `/api/practice/saved/${id}`)).status).toBe(403);
    expect((await env.call(env.readBot, "DELETE", `/api/practice/saved/${id}`)).status).toBe(403);
    expect((await env.call(env.she, "PUT", "/api/practice/saved/not-an-id")).status).toBe(404);
    // An agent may read the list.
    env.service.setSaved(env.she, id, true);
    expect((await env.call(env.readBot, "GET", "/api/practice/saved")).body.counts.total).toBe(1);
    expect((await env.call(env.bobUser, "GET", "/api/practice/saved")).body.items).toEqual([]);
  });

  it("a trashed question drops out, comes back on restore, and a deleted one is gone", () => {
    const id = make("multiple_choice");
    env.service.setSaved(env.she, id, true);
    env.service.trashQuestion(env.she, id);
    expect(env.service.listSaved(env.she).items).toEqual([]);
    expect(code(() => env.service.setSaved(env.she, id, true))).toBe("not_found");
    env.service.restoreQuestion(env.she, id);
    expect(env.service.listSaved(env.she).items.map((i) => i.questionId)).toEqual([id]);
    env.service.trashQuestion(env.she, id);
    env.service.deleteQuestion(env.she, id);
    const left = env.db.prepare("SELECT COUNT(*) AS n FROM saved_questions").get() as Json;
    expect(left.n).toBe(0);
  });

  it("a session of exactly the chosen questions", () => {
    const a = make("multiple_choice");
    make("fill_blank");
    const { session } = startWith([a]);
    expect(session.items.map((i) => i.questionId)).toEqual([a]);
    expect(session.scope).toEqual({ kind: "questions", questionIds: [a] });
    env.service.trashQuestion(env.she, a);
    expect(code(() => startWith([a]))).toBe("invalid_input");
  });
});
