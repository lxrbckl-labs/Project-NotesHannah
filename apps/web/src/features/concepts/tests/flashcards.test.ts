import type { ConceptPage } from "@notes/schema";
import { describe, expect, it } from "vitest";
import { conceptFlashcards } from "../model/flashcards";

type Group = ConceptPage["groups"][number];

const item = (name: string) => ({ concept: { name } }) as unknown as Group["items"][number];
const group = (type: Group["type"], direction: Group["direction"], names: string[]): Group => ({
  type,
  direction,
  label: "",
  items: names.map(item),
});
const page = (summary: string, groups: Group[], name = "Propranolol") =>
  ({
    concept: { name, summary: summary ? [{ text: summary }] : [] },
    groups,
  }) as unknown as Pick<ConceptPage, "concept" | "groups">;

describe("concept flashcards", () => {
  it("makes one card per kind of relation, in the page's order", () => {
    const cards = conceptFlashcards(
      page("", [
        group("causes_adverse_effect", "out", ["Bradycardia", "Fatigue", "Bronchospasm"]),
        group("has_mechanism", "out", ["Beta blockade"]),
        group("belongs_to_class", "out", ["Beta blockers"]),
      ]),
    );
    expect(cards).toEqual([
      { front: "Propranolol: class", back: "Beta blockers" },
      { front: "Propranolol: mechanism", back: "Beta blockade" },
      { front: "Propranolol: adverse effects", back: "Bradycardia, Fatigue, Bronchospasm" },
    ]);
  });

  it("puts four or more on separate lines and skips empty groups", () => {
    const cards = conceptFlashcards(
      page("", [group("treats", "out", ["A", "B", "C", "D"]), group("acts_on", "out", [])]),
    );
    expect(cards).toEqual([{ front: "Propranolol: indications", back: "A\nB\nC\nD" }]);
  });

  it("adds a what-is-it card from the summary and caps long sides", () => {
    const cards = conceptFlashcards(page("x".repeat(3000), []));
    expect(cards).toHaveLength(1);
    expect(cards[0]?.front).toBe("Propranolol: what is it?");
    expect(cards[0]?.back).toHaveLength(2000);
  });

  it("names incoming relations by their page titles and merges repeated names", () => {
    const cards = conceptFlashcards(
      page(
        "",
        [
          group("belongs_to_class", "in", ["Propranolol", "Atenolol"]),
          group("interacts_with", "out", ["Verapamil"]),
          group("interacts_with", "in", ["Verapamil", "Digoxin"]),
        ],
        "Beta blockers",
      ),
    );
    expect(cards).toEqual([
      { front: "Beta blockers: interactions", back: "Verapamil, Digoxin" },
      { front: "Beta blockers: members of this class", back: "Propranolol, Atenolol" },
    ]);
  });

  it("never makes a card whose back equals its front", () => {
    expect(
      conceptFlashcards(page("", [group("treats", "out", ["Propranolol: indications"])])),
    ).toEqual([{ front: "Propranolol: indications", back: "Propranolol: indications" }].slice(1));
  });
});
