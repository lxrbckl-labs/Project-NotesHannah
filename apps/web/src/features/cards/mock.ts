import type { CourseOption } from "../exams/types";
import type { CardSet, CardSetsApi, SetCard } from "./types";

/** Sets kept in memory, for tests and the demo. */
export function createMockCardSets(
  seed: {
    courses?: CourseOption[];
    sets?: Array<{ name: string; courseId: string; cards?: Array<Partial<SetCard>> }>;
  } = {},
): CardSetsApi {
  const courses = seed.courses ?? [
    { id: "nod_course1", name: "Pharmacology II", term: "Fall 2026" },
    { id: "nod_course2", name: "Pharmacotherapy I", term: "Fall 2026" },
  ];
  let n = 0;
  const sets = new Map<string, { set: CardSet; cards: SetCard[] }>();
  const card = (c: Partial<SetCard>): SetCard => ({
    id: `que_${++n}`,
    front: "",
    back: "",
    starred: false,
    draft: false,
    by: "user",
    sources: 0,
    ...c,
  });
  const count = (id: string): CardSet => {
    const entry = sets.get(id);
    if (!entry) throw new Error("No such card set.");
    const live = entry.cards.filter((c) => !c.draft);
    entry.set = {
      ...entry.set,
      cards: live.length,
      starred: live.filter((c) => c.starred).length,
      drafts: entry.cards.length - live.length,
    };
    return entry.set;
  };
  const make = (name: string, courseId: string, nodeId?: string): CardSet => {
    const course = courses.find((c) => c.id === courseId);
    const set: CardSet = {
      id: `cst_${++n}`,
      name,
      courseId,
      course: course?.name ?? "",
      term: course?.term ?? "",
      nodeId: nodeId ?? null,
      cards: 0,
      due: 0,
      starred: 0,
      drafts: 0,
      updatedAt: new Date(2026, 11, 1, 0, 0, n).toISOString(),
    };
    sets.set(set.id, { set, cards: [] });
    return set;
  };
  for (const s of seed.sets ?? []) {
    const set = make(s.name, s.courseId);
    (sets.get(set.id) as { cards: SetCard[] }).cards = (s.cards ?? []).map(card);
    count(set.id);
  }
  const entry = (id: string) => {
    const e = sets.get(id);
    if (!e) throw new Error("No such card set.");
    return e;
  };
  return {
    listSets: async () => [...sets.keys()].map(count).reverse(),
    getSet: async (id) => ({ set: count(id), cards: [...entry(id).cards] }),
    createSet: async ({ name, courseId, nodeId }) => make(name, courseId, nodeId),
    renameSet: async (id, name) => {
      entry(id).set.name = name;
      return count(id);
    },
    deleteSet: async (id) => void sets.delete(id),
    addCards: async (id, cards) => {
      const added = cards.map((c) => card(c));
      entry(id).cards.push(...added);
      return added;
    },
    updateCard: async (id, cardId, patch) => {
      const e = entry(id);
      const i = e.cards.findIndex((c) => c.id === cardId);
      if (i < 0) throw new Error("No such card in this set.");
      e.cards[i] = { ...(e.cards[i] as SetCard), ...patch };
      return e.cards[i] as SetCard;
    },
    deleteCard: async (id, cardId) => {
      const e = entry(id);
      e.cards = e.cards.filter((c) => c.id !== cardId);
    },
    reorderCards: async (id, ids) => {
      const e = entry(id);
      const at = (c: SetCard) => (ids.includes(c.id) ? ids.indexOf(c.id) : ids.length);
      e.cards = [...e.cards].sort((a, b) => at(a) - at(b));
    },
    acceptDrafts: async (id, ids) => {
      for (const c of entry(id).cards) if (!ids || ids.includes(c.id)) c.draft = false;
    },
    listCourses: async () => courses,
  };
}
