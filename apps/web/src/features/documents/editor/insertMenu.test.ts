import { describe, expect, it } from "vitest";
import { filterTypes } from "./InsertMenu";

describe("finding a block type", () => {
  it("matches the name and keywords, every word, case and accents ignored", () => {
    expect(filterTypes("")).toEqual(filterTypes("   "));
    expect(filterTypes("DRUG")).toContain("drug_card");
    expect(filterTypes("card drug")).toContain("drug_card");
    expect(filterTypes("tablé")).toContain("table");
    expect(filterTypes("zzz")).toEqual([]);
  });
});
