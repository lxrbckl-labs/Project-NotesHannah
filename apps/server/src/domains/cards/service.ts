import { randomUUID } from "node:crypto";
import { NodeId, QuestionId } from "@notes/schema";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import type { AuthContext } from "../../http/auth-context.js";
import type { ServerDeps } from "../../http/deps.js";
import { AppError } from "../../http/errors.js";
import type { PracticeService } from "../practice/index.js";
import { loadTree } from "../practice/tree.js";

/**
 * Flashcard sets: a named pile of cards kept for a course. A card is a flashcard question, so its
 * review schedule and trash are the practice ones; this module owns which set a card is in, its
 * place, its star, and whether it is an agent's draft she has not accepted yet.
 *
 * Cards she types are hers and need no source. Cards an agent adds must cite her notes (the
 * question rules), and arrive as drafts.
 */

const Text = (what: string) =>
  z
    .string()
    .trim()
    .min(1, `${what} must not be empty`)
    .max(2000, `${what} is at most 2000 characters`);

export const CreateSetInput = z.strictObject({
  name: z.string().trim().min(1, "name must not be empty").max(80),
  courseId: NodeId,
  /** The lecture, folder or document the set is about, when it is about one. */
  nodeId: NodeId.optional(),
});
export const UpdateSetInput = z.strictObject({
  name: z.string().trim().min(1, "name must not be empty").max(80),
});
export const AddCardsInput = z.strictObject({
  cards: z
    .array(
      z.strictObject({
        front: Text("front"),
        back: Text("back"),
        explanation: z.string().max(4000).optional(),
        /** Where it came from: required from an agent, never from her. */
        sources: z.array(z.unknown()).max(10).optional(),
      }),
    )
    .min(1)
    .max(200),
  /** File the cards under this lecture or note instead of the set's own place. */
  nodeId: NodeId.optional(),
});
export const UpdateCardInput = z
  .strictObject({
    front: Text("front").optional(),
    back: Text("back").optional(),
    starred: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Send front, back or starred." });
export const OrderInput = z.strictObject({ ids: z.array(QuestionId).min(1).max(2000) });
export const AcceptInput = z.strictObject({
  /** The drafts to keep; every draft of the set when left out. */
  ids: z.array(QuestionId).min(1).max(2000).optional(),
});

export interface CardSetView {
  id: string;
  name: string;
  courseId: string | null;
  /** Course and term names, for showing and grouping; empty when the course is gone. */
  course: string;
  term: string;
  nodeId: string | null;
  cards: number;
  due: number;
  starred: number;
  drafts: number;
  updatedAt: string;
}
export interface CardView {
  id: string;
  front: string;
  back: string;
  starred: boolean;
  draft: boolean;
  /** Who wrote it. */
  by: "user" | "agent";
  /** How many places in her notes it cites. */
  sources: number;
}

interface SetRow {
  id: string;
  course_node_id: string | null;
  node_id: string | null;
  name: string;
  updated_at: string;
  cards: number;
  due: number;
  starred: number;
  drafts: number;
}
interface CardRow {
  id: string;
  data: string;
  author_type: "user" | "agent";
  starred: number;
  draft: number;
  citations: number;
}

const SET_EXAMPLE = { name: "Beta blockers", courseId: "nod_..." };
const CARDS_EXAMPLE = {
  cards: [
    {
      front: "Propranolol: class",
      back: "Non-selective beta blocker",
      sources: [{ fileId: "fil_...", pageId: "pag_...", quote: "the exact words on the page" }],
    },
  ],
};

export function createCardSets(deps: Pick<ServerDeps, "db" | "now">, practice: PracticeService) {
  const db: Db = deps.db;
  const nowIso = () => new Date(deps.now()).toISOString();

  function assertWrite(auth: AuthContext): void {
    if (auth.scope !== "write") {
      throw new AppError("read_only_key", "This API key is read-only.", {
        hint: "Create a read-write key in Settings to make changes.",
      });
    }
  }
  function parse<T extends z.ZodType>(schema: T, raw: unknown, example: unknown): z.infer<T> {
    const result = schema.safeParse(raw);
    if (result.success) return result.data;
    throw new AppError("invalid_input", "The request is not valid.", {
      hint: result.error.issues
        .map((i) => `${i.path.join(".") || "(body)"}: ${i.message}`)
        .join("; "),
      example,
    });
  }

  const LIVE = "q.trashed_at IS NULL AND q.type = 'flashcard'";
  const setSql = (where: string) => `
    SELECT s.id, s.course_node_id, s.node_id, s.name, s.updated_at,
      (SELECT COUNT(*) FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         WHERE c.set_id = s.id AND ${LIVE} AND c.draft = 0) AS cards,
      (SELECT COUNT(*) FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         JOIN card_states k ON k.question_id = q.id AND k.user_id = s.user_id
         WHERE c.set_id = s.id AND ${LIVE} AND c.draft = 0 AND k.due <= @now) AS due,
      (SELECT COUNT(*) FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         WHERE c.set_id = s.id AND ${LIVE} AND c.draft = 0 AND c.starred = 1) AS starred,
      (SELECT COUNT(*) FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         WHERE c.set_id = s.id AND ${LIVE} AND c.draft = 1) AS drafts
    FROM card_sets s WHERE s.user_id = @user AND s.trashed_at IS NULL ${where}`;

  function views(userId: string, rows: readonly SetRow[]): CardSetView[] {
    const tree = loadTree(db, userId);
    return rows.map((r) => {
      const course = r.course_node_id ? tree.nodes.get(r.course_node_id) : undefined;
      const term = course?.parentId ? tree.nodes.get(course.parentId) : undefined;
      return {
        id: r.id,
        name: r.name,
        courseId: r.course_node_id,
        course: course && !course.trashed ? course.name : "",
        term: term?.name ?? "",
        nodeId: r.node_id,
        cards: r.cards,
        due: r.due,
        starred: r.starred,
        drafts: r.drafts,
        updatedAt: r.updated_at,
      };
    });
  }

  function rowOf(userId: string, id: string): SetRow {
    const row = db.prepare(setSql("AND s.id = @id")).get({ user: userId, id, now: nowIso() }) as
      | SetRow
      | undefined;
    if (!row) {
      throw new AppError("not_found", "No such card set.", {
        hint: "Card set IDs look like cst_...; list them with GET /api/card-sets.",
      });
    }
    return row;
  }
  const touch = (id: string) =>
    db.prepare("UPDATE card_sets SET updated_at = ? WHERE id = ?").run(nowIso(), id);

  /** Her sets, the most recently changed first. */
  function list(auth: AuthContext): { items: CardSetView[] } {
    const rows = db
      .prepare(`${setSql("")} ORDER BY s.updated_at DESC, s.id`)
      .all({ user: auth.userId, now: nowIso() }) as SetRow[];
    return { items: views(auth.userId, rows) };
  }

  function cardsOf(setId: string): CardView[] {
    const rows = db
      .prepare(
        `SELECT q.id, q.data, q.author_type, c.starred, c.draft,
           (SELECT COUNT(*) FROM question_citations x WHERE x.question_id = q.id) AS citations
         FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         WHERE c.set_id = ? AND ${LIVE} ORDER BY c.position, q.seq`,
      )
      .all(setId) as CardRow[];
    return rows.map((r) => {
      const data = JSON.parse(r.data) as { front?: string; back?: string };
      return {
        id: r.id,
        front: data.front ?? "",
        back: data.back ?? "",
        starred: r.starred === 1,
        draft: r.draft === 1,
        by: r.author_type,
        sources: r.citations,
      };
    });
  }

  function get(auth: AuthContext, id: string): { set: CardSetView; cards: CardView[] } {
    const [set] = views(auth.userId, [rowOf(auth.userId, id)]) as [CardSetView];
    return { set, cards: cardsOf(id) };
  }

  function create(auth: AuthContext, raw: unknown): CardSetView {
    assertWrite(auth);
    const input = parse(CreateSetInput, raw, SET_EXAMPLE);
    const tree = loadTree(db, auth.userId);
    const course = tree.nodes.get(input.courseId);
    if (!course || course.trashed || course.kind !== "course") {
      throw new AppError("invalid_input", "courseId is not one of her courses.", {
        hint: "Pass the ID of a course (kind: course) that is not in the trash.",
        example: SET_EXAMPLE,
      });
    }
    if (input.nodeId) {
      const node = tree.nodes.get(input.nodeId);
      if (!node || node.trashed || !tree.chain(input.nodeId).includes(input.courseId)) {
        throw new AppError("invalid_input", "nodeId is not inside that course.", {
          hint: "Pass a lecture, folder or document of the course, or leave nodeId out.",
          example: SET_EXAMPLE,
        });
      }
    }
    const id = `cst_${randomUUID().replaceAll("-", "")}`;
    const now = nowIso();
    db.prepare(
      `INSERT INTO card_sets (id, user_id, course_node_id, node_id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, auth.userId, input.courseId, input.nodeId ?? null, input.name, now, now);
    return get(auth, id).set;
  }

  function rename(auth: AuthContext, id: string, raw: unknown): CardSetView {
    assertWrite(auth);
    const input = parse(UpdateSetInput, raw, { name: "Beta blockers" });
    rowOf(auth.userId, id);
    db.prepare("UPDATE card_sets SET name = ?, updated_at = ? WHERE id = ?").run(
      input.name,
      nowIso(),
      id,
    );
    return get(auth, id).set;
  }

  /** Remove a set. Its cards go to the trash with it, where each can still be restored. */
  function remove(auth: AuthContext, id: string): { trashedCards: number } {
    assertWrite(auth);
    rowOf(auth.userId, id);
    const cards = cardsOf(id);
    db.transaction(() => {
      for (const card of cards) practice.trashQuestion(auth, card.id);
      db.prepare("UPDATE card_sets SET trashed_at = ? WHERE id = ?").run(nowIso(), id);
    })();
    return { trashedCards: cards.length };
  }

  /**
   * Add cards to the end of a set. Hers need no source; an agent's must cite her notes and wait
   * as drafts until she accepts them.
   */
  function addCards(auth: AuthContext, id: string, raw: unknown): { cards: CardView[] } {
    assertWrite(auth);
    const input = parse(AddCardsInput, raw, CARDS_EXAMPLE);
    const set = rowOf(auth.userId, id);
    // Without a lecture or note of its own, a card is filed in the course's Practice section
    // (questions are never filed under the course itself).
    const practiceSection = () => {
      if (!set.course_node_id) return undefined;
      for (const node of loadTree(db, auth.userId).nodes.values()) {
        if (node.parentId === set.course_node_id && node.section === "practice" && !node.trashed)
          return node.id;
      }
      return undefined;
    };
    const home = input.nodeId ?? set.node_id ?? practiceSection();
    if (!home) {
      throw new AppError("conflict", "This set has no course to file new cards under.", {
        hint: "Pass nodeId: the lecture or course the cards belong to.",
        example: { ...CARDS_EXAMPLE, nodeId: "nod_..." },
      });
    }
    const mine = auth.actor.type === "user";
    const added = db.transaction(() => {
      const result = practice.createQuestions(auth, {
        nodeIds: [home],
        questions: input.cards.map((c) => ({
          type: "flashcard",
          front: c.front,
          back: c.back,
          ...(c.explanation ? { explanation: c.explanation } : {}),
          ...(c.sources?.length ? { sources: c.sources } : mine ? { handmade: true } : {}),
        })),
      });
      const next = db
        .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS n FROM card_set_cards WHERE set_id = ?")
        .get(id) as { n: number };
      const insert = db.prepare(
        "INSERT INTO card_set_cards (set_id, question_id, user_id, position, draft) VALUES (?, ?, ?, ?, ?)",
      );
      result.created.forEach((q, i) => {
        insert.run(id, q.id, auth.userId, next.n + i, mine ? 0 : 1);
      });
      touch(id);
      return new Set(result.created.map((q) => q.id));
    })();
    return { cards: cardsOf(id).filter((c) => added.has(c.id)) };
  }

  function memberOf(setId: string, cardId: string): void {
    const row = db
      .prepare(
        `SELECT 1 FROM card_set_cards c JOIN questions q ON q.id = c.question_id
         WHERE c.set_id = ? AND c.question_id = ? AND ${LIVE}`,
      )
      .get(setId, cardId);
    if (!row) {
      throw new AppError("not_found", "No such card in this set.", {
        hint: `List the set's cards with GET /api/card-sets/${setId}.`,
      });
    }
  }

  function updateCard(auth: AuthContext, id: string, cardId: string, raw: unknown): CardView {
    assertWrite(auth);
    const input = parse(UpdateCardInput, raw, { front: "Propranolol: class" });
    rowOf(auth.userId, id);
    memberOf(id, cardId);
    db.transaction(() => {
      if (input.front !== undefined || input.back !== undefined) {
        const {
          id: _id,
          author: _author,
          createdAt: _c,
          updatedAt: _u,
          review: _r,
          ...content
        } = practice.getQuestion(auth, cardId).question as unknown as Record<string, unknown>;
        practice.updateQuestion(auth, cardId, {
          question: {
            ...content,
            ...(input.front !== undefined ? { front: input.front } : {}),
            ...(input.back !== undefined ? { back: input.back } : {}),
          },
        });
      }
      if (input.starred !== undefined) {
        db.prepare(
          "UPDATE card_set_cards SET starred = ? WHERE set_id = ? AND question_id = ?",
        ).run(input.starred ? 1 : 0, id, cardId);
      }
      touch(id);
    })();
    return cardsOf(id).find((c) => c.id === cardId) as CardView;
  }

  /** Take a card out of the set: it goes to the trash, and comes back to the set if restored. */
  function removeCard(auth: AuthContext, id: string, cardId: string): void {
    assertWrite(auth);
    rowOf(auth.userId, id);
    memberOf(id, cardId);
    practice.trashQuestion(auth, cardId);
    touch(id);
  }

  /** Put the cards in this order. Cards left out keep their order after the ones named. */
  function reorder(auth: AuthContext, id: string, raw: unknown): { cards: CardView[] } {
    assertWrite(auth);
    const input = parse(OrderInput, raw, { ids: ["que_..."] });
    rowOf(auth.userId, id);
    const have = cardsOf(id).map((c) => c.id);
    const named = input.ids.filter((x, i, all) => have.includes(x) && all.indexOf(x) === i);
    const order = [...named, ...have.filter((x) => !named.includes(x))];
    db.transaction(() => {
      const put = db.prepare(
        "UPDATE card_set_cards SET position = ? WHERE set_id = ? AND question_id = ?",
      );
      order.forEach((cardId, i) => {
        put.run(i, id, cardId);
      });
      touch(id);
    })();
    return { cards: cardsOf(id) };
  }

  /** Keep drafts an agent wrote: they become ordinary cards of the set. */
  function accept(auth: AuthContext, id: string, raw: unknown): { cards: CardView[] } {
    assertWrite(auth);
    const input = parse(AcceptInput, raw ?? {}, { ids: ["que_..."] });
    rowOf(auth.userId, id);
    db.transaction(() => {
      if (input.ids) {
        const put = db.prepare(
          "UPDATE card_set_cards SET draft = 0 WHERE set_id = ? AND question_id = ?",
        );
        for (const cardId of input.ids) put.run(id, cardId);
      } else {
        db.prepare("UPDATE card_set_cards SET draft = 0 WHERE set_id = ?").run(id);
      }
      touch(id);
    })();
    return { cards: cardsOf(id) };
  }

  return { list, get, create, rename, remove, addCards, updateCard, removeCard, reorder, accept };
}

export type CardSets = ReturnType<typeof createCardSets>;
