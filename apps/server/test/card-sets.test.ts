import { beforeEach, describe, expect, it } from "vitest";
import { type CardSets, createCardSets } from "../src/domains/cards/index.js";
import { AppError } from "../src/http/errors.js";
import { type Env, setupPractice } from "./practice-helpers.js";

let env: Env;
let sp: ReturnType<Env["spine"]>;
let cite: ReturnType<Env["addPage"]>["cite"];
let sets: CardSets;

beforeEach(() => {
  env = setupPractice();
  sp = env.spine(env.alice, 3);
  cite = env.addPage().cite;
  sets = createCardSets(env.deps, env.service);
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
const newSet = (name = "Beta blockers") => sets.create(env.she, { name, courseId: sp.course.id });

describe("flashcard sets", () => {
  it("a set belongs to a course and starts empty", () => {
    const set = newSet();
    expect(set).toMatchObject({ name: "Beta blockers", courseId: sp.course.id, cards: 0, due: 0 });
    expect(set.course).toBe(sp.course.name);
    expect(sets.list(env.she).items.map((s) => s.id)).toEqual([set.id]);
    expect(code(() => sets.create(env.she, { name: "x", courseId: sp.lectures[0] }))).toBe(
      "invalid_input",
    );
  });

  it("cards she types need no source, and are due at once", () => {
    const set = newSet();
    const { cards } = sets.addCards(env.she, set.id, {
      cards: [
        { front: "Propranolol", back: "Non-selective beta blocker" },
        { front: "Metoprolol", back: "Beta-1 selective" },
      ],
    });
    expect(cards.map((c) => [c.front, c.by, c.draft, c.sources])).toEqual([
      ["Propranolol", "user", false, 0],
      ["Metoprolol", "user", false, 0],
    ]);
    const question = env.service.getQuestion(env.she, cards[0]?.id as string);
    expect(question.question).toMatchObject({ type: "flashcard", handmade: true });
    // Filed in the course's Practice section, since a set is for a course.
    expect(
      env.db.prepare("SELECT section FROM nodes WHERE id = ?").get(question.nodeIds[0] as string),
    ).toEqual({ section: "practice" });
    expect(sets.get(env.she, set.id).set).toMatchObject({ cards: 2, due: 2, drafts: 0 });
  });

  it("an agent's cards must cite her notes and arrive as drafts until she accepts them", () => {
    const set = newSet();
    expect(code(() => sets.addCards(env.bot, set.id, { cards: [{ front: "a", back: "b" }] }))).toBe(
      "invalid_input",
    );
    const { cards } = sets.addCards(env.bot, set.id, {
      cards: [{ front: "Atenolol", back: "Beta-1 selective", sources: [cite] }],
    });
    expect(cards[0]).toMatchObject({ by: "agent", draft: true, sources: 1 });
    expect(sets.get(env.she, set.id).set).toMatchObject({ cards: 0, drafts: 1 });
    sets.accept(env.she, set.id, {});
    expect(sets.get(env.she, set.id).set).toMatchObject({ cards: 1, drafts: 0 });
  });

  it("an agent cannot call a card handmade to skip the source", () => {
    const res = env.service.validateQuestions(env.bot, [
      { type: "flashcard", front: "a", back: "b", handmade: true },
    ]);
    expect(res.valid).toBe(0);
    expect(res.problems[0]?.problems[0]?.path).toBe("$.handmade");
  });

  it("edits, stars, reorders and removes cards", () => {
    const set = newSet();
    const [a, b, c] = sets
      .addCards(env.she, set.id, {
        cards: ["a", "b", "c"].map((x) => ({ front: x, back: `answer ${x}` })),
      })
      .cards.map((x) => x.id) as [string, string, string];
    expect(sets.updateCard(env.she, set.id, a, { back: "changed" })).toMatchObject({
      front: "a",
      back: "changed",
    });
    expect(sets.updateCard(env.she, set.id, b, { starred: true }).starred).toBe(true);
    expect(sets.reorder(env.she, set.id, { ids: [c, a] }).cards.map((x) => x.front)).toEqual([
      "c",
      "a",
      "b",
    ]);
    sets.removeCard(env.she, set.id, a);
    const after = sets.get(env.she, set.id);
    expect(after.cards.map((x) => x.front)).toEqual(["c", "b"]);
    expect(after.set).toMatchObject({ cards: 2, starred: 1 });
    // The card is in the trash, not gone, and returns to its set when restored.
    env.service.restoreQuestion(env.she, a);
    expect(sets.get(env.she, set.id).cards).toHaveLength(3);
    expect(code(() => sets.updateCard(env.she, set.id, "que_nope", { starred: true }))).toBe(
      "not_found",
    );
  });

  it("removing a set sends its cards to the trash", () => {
    const set = newSet();
    const [card] = sets.addCards(env.she, set.id, { cards: [{ front: "a", back: "b" }] }).cards;
    expect(sets.remove(env.she, set.id)).toEqual({ trashedCards: 1 });
    expect(sets.list(env.she).items).toEqual([]);
    expect(env.service.getQuestion(env.she, card?.id as string).trashedAt).not.toBeNull();
    expect(code(() => sets.get(env.she, set.id))).toBe("not_found");
  });

  it("is hers: another user cannot read or add to it", () => {
    const set = newSet();
    expect(code(() => sets.get(env.bobUser, set.id))).toBe("not_found");
    expect(
      code(() => sets.addCards(env.bobUser, set.id, { cards: [{ front: "a", back: "b" }] })),
    ).toBe("not_found");
  });

  it("is served over HTTP: the set is hers to make, an agent may only add cited drafts", async () => {
    const made = await env.call(env.she, "POST", "/api/card-sets", {
      name: "Diuretics",
      courseId: sp.course.id,
    });
    expect(made.status).toBe(201);
    const id = made.body.set.id as string;
    expect(
      (await env.call(env.bot, "POST", "/api/card-sets", { name: "x", courseId: sp.course.id }))
        .status,
    ).toBe(403);
    const mine = await env.call(env.she, "POST", `/api/card-sets/${id}/cards`, {
      cards: [{ front: "Furosemide", back: "Loop diuretic" }],
    });
    expect(mine.status).toBe(201);
    const drafts = await env.call(env.bot, "POST", `/api/card-sets/${id}/cards`, {
      cards: [{ front: "Spironolactone", back: "Aldosterone antagonist", sources: [cite] }],
    });
    expect(drafts.status).toBe(201);
    expect(drafts.body.cards[0].draft).toBe(true);
    expect((await env.call(env.bot, "POST", `/api/card-sets/${id}/accept`, {})).status).toBe(403);
    expect((await env.call(env.she, "POST", `/api/card-sets/${id}/accept`, {})).status).toBe(200);
    const got = await env.call(env.readBot, "GET", `/api/card-sets/${id}`);
    expect(got.body.set).toMatchObject({ cards: 2, drafts: 0 });
    const cardId = got.body.cards[0].id as string;
    expect(
      (await env.call(env.she, "PATCH", `/api/card-sets/${id}/cards/${cardId}`, { starred: true }))
        .body.card.starred,
    ).toBe(true);
    expect((await env.call(env.she, "DELETE", `/api/card-sets/${id}/cards/${cardId}`)).status).toBe(
      204,
    );
    expect((await env.call(env.she, "DELETE", `/api/card-sets/${id}`)).body).toEqual({
      trashedCards: 1,
    });
    expect((await env.call(env.she, "GET", "/api/card-sets")).body.items).toEqual([]);
  });
});
