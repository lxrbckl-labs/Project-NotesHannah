import type { SavedReference } from "@notes/schema";
import { describe, expect, it } from "vitest";
import { filterReferences } from "./filter";

const ref = (title: string, note = "", url = "https://example.org/"): SavedReference =>
  ({ id: title, title, note, url }) as SavedReference;

describe("filterReferences", () => {
  const list = [
    ref("Renal dosing chart", "See the DoseDex table"),
    ref("DoseDex calculator"),
    ref("Épinéphrine guide", "", "https://pharmguides.example/epi"),
  ];

  it("keeps the list as it is when there are no words", () => {
    expect(filterReferences(list, "  ").map((r) => r.title)).toEqual(list.map((r) => r.title));
  });

  it("needs every word in the title, note or address, title matches first", () => {
    expect(filterReferences(list, "dosedex").map((r) => r.title)).toEqual([
      "DoseDex calculator",
      "Renal dosing chart",
    ]);
    expect(filterReferences(list, "renal dosedex").map((r) => r.title)).toEqual([
      "Renal dosing chart",
    ]);
    expect(filterReferences(list, "pharmguides")).toHaveLength(1);
  });

  it("ignores case and accents", () => {
    expect(filterReferences(list, "EPINEPH").map((r) => r.title)).toEqual(["Épinéphrine guide"]);
  });
});
