import type { SavedReference } from "@notes/schema";
import { containsWords, queryWords } from "../search/match";

/**
 * Her references that hold every word, the way the header search's "Your saved references" group
 * finds them: in the title, the note or the address, case and accents ignored. Those with every word
 * in the title come first; otherwise the list keeps its order (pinned first, then newest).
 */
export function filterReferences(list: readonly SavedReference[], text: string): SavedReference[] {
  const words = queryWords(text);
  if (words.length === 0) return [...list];
  const found = list.filter((r) => containsWords(`${r.title} ${r.note} ${r.url}`, words));
  const inTitle = (r: SavedReference) => (containsWords(r.title, words) ? 0 : 1);
  return found
    .map((r, index) => ({ r, index }))
    .sort((a, b) => inTitle(a.r) - inTitle(b.r) || a.index - b.index)
    .map(({ r }) => r);
}
