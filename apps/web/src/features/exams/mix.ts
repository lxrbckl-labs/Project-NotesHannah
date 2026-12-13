import { QUESTION_TYPES, type QuestionMix, type QuestionType } from "../practice/types";

/** The most questions one practice exam can ask (the server's limit for a session). */
export const MAX_EXAM_LENGTH = 100;

/** The types a practice exam can ask. Flashcards are reviewed on their own screen, not sat. */
export const EXAM_TYPES = QUESTION_TYPES.filter((t) => t !== "flashcard");

export type Counts = Record<QuestionType, number>;

export const total = (mix: QuestionMix): number =>
  Object.values(mix).reduce((sum: number, n) => sum + (n ?? 0), 0);

/**
 * A first suggestion: `length` questions shared across the types in proportion to how many
 * each has, whole numbers, the largest remainders rounded up.
 */
export function suggest(counts: Counts, length = 10): QuestionMix {
  const types = EXAM_TYPES.filter((t) => counts[t] > 0);
  const have = types.reduce((sum, t) => sum + counts[t], 0);
  const want = Math.min(length, have, MAX_EXAM_LENGTH);
  if (want === 0) return {};
  const mix: QuestionMix = {};
  const rest: Array<{ t: QuestionType; part: number }> = [];
  let given = 0;
  for (const t of types) {
    const exact = (want * counts[t]) / have;
    mix[t] = Math.floor(exact);
    given += Math.floor(exact);
    rest.push({ t, part: exact - Math.floor(exact) });
  }
  rest.sort((a, b) => b.part - a.part);
  for (const { t } of rest) {
    if (given >= want) break;
    mix[t] = (mix[t] ?? 0) + 1;
    given++;
  }
  return mix;
}

/**
 * A saved setup made to fit this exam: no type asks for more than the exam has. `short` names
 * the types that had to give way, so she is told rather than quietly handed fewer.
 */
export function fit(mix: QuestionMix, counts: Counts): { mix: QuestionMix; short: QuestionType[] } {
  const out: QuestionMix = {};
  const short: QuestionType[] = [];
  for (const t of EXAM_TYPES) {
    const asked = mix[t] ?? 0;
    if (asked === 0) continue;
    const got = Math.min(asked, counts[t]);
    if (got < asked) short.push(t);
    if (got > 0) out[t] = got;
  }
  return { mix: out, short };
}

/** "30 multiple choice, 2 cases" for a chip or a line of text. */
export function mixWords(mix: QuestionMix, labels: Record<QuestionType, string>): string {
  return EXAM_TYPES.filter((t) => (mix[t] ?? 0) > 0)
    .map((t) => `${mix[t]} ${labels[t].toLowerCase()}`)
    .join(", ");
}
