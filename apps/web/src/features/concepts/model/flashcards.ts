import type { ConceptPage, RelationType } from "@notes/schema";
import { relationSections, sectionTitle } from "./relations";
import { plainText } from "./text";

export interface ConceptCard {
  front: string;
  back: string;
}

/** The longest a side of a card may be. */
export const CARD_SIDE_MAX = 2000;

/** What each outgoing relation asks, in plain words. Anything missing falls back to its page title. */
const ASKED: Partial<Record<RelationType, string>> = {
  belongs_to_class: "class",
  has_mechanism: "mechanism",
  acts_on: "targets",
  treats: "indications",
  causes_adverse_effect: "adverse effects",
  interacts_with: "interactions",
  contraindicated_in: "contraindications",
  monitored_by: "monitoring",
};

function cap(text: string): string {
  return text.length > CARD_SIDE_MAX ? text.slice(0, CARD_SIDE_MAX).trimEnd() : text;
}

/**
 * Flashcards from what a concept's page shows: one per kind of relation ("Propranolol: class"
 * with the related names on the back) and one for its summary ("Propranolol: what is it?").
 * Empty groups are skipped, and a card never has the same words on both sides.
 */
export function conceptFlashcards(data: Pick<ConceptPage, "concept" | "groups">): ConceptCard[] {
  const name = data.concept.name.trim();
  if (!name) return [];
  const cards: ConceptCard[] = [];
  const add = (front: string, back: string) => {
    const f = cap(front.trim());
    const b = cap(back.trim());
    if (!b || b === f) return;
    cards.push({ front: f, back: b });
  };

  const summary = plainText(data.concept.summary);
  if (summary) add(`${name}: what is it?`, summary);

  // Two sections can ask the same thing (a relation listed both ways); their names share a card.
  const byAsk = new Map<string, string[]>();
  for (const section of relationSections(data.groups)) {
    const asked =
      section.direction === "out"
        ? (ASKED[section.type] ?? sectionTitle(section.type, "out").toLowerCase())
        : sectionTitle(section.type, "in").toLowerCase();
    const names = byAsk.get(asked) ?? [];
    for (const item of section.group.items) {
      const related = item.concept.name.trim();
      if (related && !names.includes(related)) names.push(related);
    }
    byAsk.set(asked, names);
  }
  for (const [asked, names] of byAsk) {
    if (names.length === 0) continue;
    add(`${name}: ${asked}`, names.join(names.length > 3 ? "\n" : ", "));
  }
  return cards;
}
