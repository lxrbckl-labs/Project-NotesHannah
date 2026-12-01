import { describe, expect, it } from "vitest";
import {
  attributionLabel,
  REFERENCE_SITES,
  ReferenceSource,
  referenceSourceOf,
  siteSearchUrl,
} from "../src/index.js";

const site = (id: string) => {
  const found = REFERENCE_SITES.find((s) => s.id === id);
  if (!found) throw new Error(`no site ${id}`);
  return found;
};

describe("reference sites", () => {
  it("lists PharmGuides first and Lexicomp second, one entry per known source", () => {
    expect(REFERENCE_SITES.map((s) => s.id)).toEqual(["pharmguides", "lexicomp"]);
    expect(new Set(REFERENCE_SITES.map((s) => s.id))).toEqual(new Set(ReferenceSource.options));
  });

  it("says what each search goes by and whether it needs her sign-in", () => {
    expect(site("pharmguides")).toMatchObject({ searchBy: "condition", needsSignIn: false });
    expect(site("lexicomp")).toMatchObject({
      name: "Lexicomp",
      home: "https://online.lexi.com/lco/action/home",
      searchBy: "drug",
      needsSignIn: true,
      searchHint: "Search Lexicomp by drug name",
      parts: [],
      topics: [],
    });
  });

  it("every site's own addresses are on its hosts, and a search has a hint and a basis", () => {
    for (const s of REFERENCE_SITES) {
      const hosts = [s.home, ...s.parts.map((p) => p.href)].map((u) => new URL(u).hostname);
      for (const h of hosts) expect(s.hosts).toContain(h);
      expect(referenceSourceOf(s.home)).toBe(s.id);
      if (s.searchPattern) {
        expect(s.searchPattern).toContain("{words}");
        expect(s.searchHint).toBeTruthy();
        expect(s.searchBy).not.toBeNull();
      }
    }
  });

  it("builds Lexicomp's search by drug name, encoding spaces, slashes and quotes", () => {
    const lexi = site("lexicomp");
    expect(siteSearchUrl(lexi, "metoprolol")).toBe(
      "https://online.lexi.com/lco/action/search?q=metoprolol&t=name",
    );
    expect(siteSearchUrl(lexi, "  amoxicillin clavulanate ")).toBe(
      "https://online.lexi.com/lco/action/search?q=amoxicillin+clavulanate&t=name",
    );
    expect(siteSearchUrl(lexi, "trimethoprim/sulfamethoxazole")).toBe(
      "https://online.lexi.com/lco/action/search?q=trimethoprim%2Fsulfamethoxazole&t=name",
    );
    expect(siteSearchUrl(lexi, '"insulin glargine" & co')).toBe(
      "https://online.lexi.com/lco/action/search?q=%22insulin+glargine%22+%26+co&t=name",
    );
  });

  it("builds PharmGuides' search the same way", () => {
    expect(siteSearchUrl(site("pharmguides"), "heart failure / HFrEF")).toBe(
      "https://www.pharmguides.com/search/?query=heart+failure+%2F+HFrEF",
    );
  });

  it("tags a Lexicomp address by its host, and names it on a reference chip", () => {
    expect(referenceSourceOf("https://online.lexi.com/lco/action/doc/retrieve/docid/x")).toBe(
      "lexicomp",
    );
    expect(referenceSourceOf("https://lexi.com.example.org/")).toBeNull();
    expect(
      attributionLabel({ title: "Metoprolol monograph", url: "https://online.lexi.com/lco/x" }),
    ).toBe("Lexicomp · Metoprolol monograph");
  });
});
