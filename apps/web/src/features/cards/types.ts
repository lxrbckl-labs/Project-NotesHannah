import type { CourseOption } from "../exams/types";

/** A flashcard set: a named pile of cards kept for a course. */
export interface CardSet {
  id: string;
  name: string;
  courseId: string | null;
  /** Course and term names; empty when the course is gone. */
  course: string;
  term: string;
  /** The lecture or note it was made from, when it was made from one. */
  nodeId: string | null;
  /** Cards in the set, drafts not counted. */
  cards: number;
  /** Of those, how many are due for review now. */
  due: number;
  starred: number;
  /** Cards an agent wrote that she has not accepted yet. */
  drafts: number;
  updatedAt: string;
}

export interface SetCard {
  id: string;
  front: string;
  back: string;
  starred: boolean;
  draft: boolean;
  by: "user" | "agent";
  /** How many places in her notes it cites. */
  sources: number;
}

export interface NewCard {
  front: string;
  back: string;
}

/** Where sets and their cards come from. The shell injects the server; tests and the demo a mock. */
export interface CardSetsApi {
  listSets(): Promise<CardSet[]>;
  getSet(id: string): Promise<{ set: CardSet; cards: SetCard[] }>;
  createSet(input: { name: string; courseId: string; nodeId?: string }): Promise<CardSet>;
  renameSet(id: string, name: string): Promise<CardSet>;
  /** Removes the set; its cards go to the trash. */
  deleteSet(id: string): Promise<void>;
  /** Adds cards she wrote to the end of the set. `nodeId` files them under that lecture or note. */
  addCards(id: string, cards: NewCard[], nodeId?: string): Promise<SetCard[]>;
  updateCard(
    setId: string,
    cardId: string,
    patch: { front?: string; back?: string; starred?: boolean },
  ): Promise<SetCard>;
  /** The card goes to the trash. */
  deleteCard(setId: string, cardId: string): Promise<void>;
  reorderCards(setId: string, ids: string[]): Promise<void>;
  /** Keep drafts an agent wrote: the ones named, or all of them. */
  acceptDrafts(setId: string, ids?: string[]): Promise<void>;
  /** Her courses by term, for choosing where a new set belongs. */
  listCourses(): Promise<CourseOption[]>;
}
