import { describe, expect, it } from "vitest";
import {
  BUILT_IN_RESOURCES,
  lookupLabel,
  outsideSearchLabel,
  resourceForUrl,
  SEARCHABLE_RESOURCES,
} from "./registry";

const [pharmGuides, lexicomp] = SEARCHABLE_RESOURCES;

describe("built-in reference sites", () => {
  it("offers PharmGuides, then Lexicomp, wherever an outside search is offered", () => {
    expect(SEARCHABLE_RESOURCES.map((s) => s.id)).toEqual(["pharmguides", "lexicomp"]);
    expect(BUILT_IN_RESOURCES).toHaveLength(2);
  });

  it("builds each site's search for the words", () => {
    expect(pharmGuides?.searchUrl("heart failure")).toBe(
      "https://www.pharmguides.com/search/?query=heart+failure",
    );
    expect(lexicomp?.searchUrl("insulin glargine")).toBe(
      "https://online.lexi.com/lco/action/search?q=insulin+glargine&t=name",
    );
  });

  it("says in the link what each search goes by and that Lexicomp needs her sign-in", () => {
    if (!pharmGuides || !lexicomp) throw new Error("missing site");
    expect(outsideSearchLabel(pharmGuides, "kidney")).toBe(
      "Guidelines on PharmGuides for “kidney” (their search goes by condition)",
    );
    expect(outsideSearchLabel(lexicomp, "kidney")).toBe(
      "Look up “kidney” on Lexicomp (drug names; needs your sign-in)",
    );
    expect(lookupLabel(pharmGuides, "Atrial fibrillation")).toBe(
      "Guidelines for Atrial fibrillation on PharmGuides",
    );
    expect(lookupLabel(lexicomp, "Metoprolol")).toBe(
      "Look up Metoprolol on Lexicomp (needs your sign-in)",
    );
  });

  it("knows a Lexicomp address by its host", () => {
    expect(resourceForUrl("https://online.lexi.com/lco/action/home")?.id).toBe("lexicomp");
    expect(resourceForUrl("https://example.org/lexi")).toBeUndefined();
  });
});
