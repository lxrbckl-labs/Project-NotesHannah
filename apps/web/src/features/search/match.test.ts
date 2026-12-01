import { describe, expect, it } from "vitest";
import { containsWords, foldText, markWords, queryWords, startsWords } from "./match";

describe("search words", () => {
  it("folds case and accents and splits on anything but letters and digits", () => {
    expect(foldText("Épinéphrine")).toBe("epinephrine");
    expect(queryWords("  Beta-BLOCKERS, β1 ")).toEqual(["beta", "blockers", "β1"]);
    expect(queryWords("!!")).toEqual([]);
  });

  it("matches every word anywhere, or at the start of a word", () => {
    expect(containsWords("DailyMed drug labels", queryWords("med LABEL"))).toBe(true);
    expect(containsWords("DailyMed drug labels", queryWords("med zzz"))).toBe(false);
    expect(startsWords("Toprol-XL", queryWords("tor"))).toBe(false);
    expect(startsWords("Toprol-XL", queryWords("xl topr"))).toBe(true);
    expect(startsWords("épinéphrine", queryWords("Epi"))).toBe(true);
  });

  it("marks the words that start with a query word", () => {
    expect(markWords("Brand name: Lopressor", queryWords("lopress"))).toEqual([
      { text: "Brand name: ", hit: false },
      { text: "Lopressor", hit: true },
    ]);
    expect(markWords("Épinéphrine dose", queryWords("epi"))).toEqual([
      { text: "Épinéphrine", hit: true },
      { text: " dose", hit: false },
    ]);
    expect(markWords("no match", [])).toEqual([{ text: "no match", hit: false }]);
  });
});
