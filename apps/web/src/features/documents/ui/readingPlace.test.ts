import { beforeEach, describe, expect, it } from "vitest";
import { PLACE_KEY, PLACES_KEPT, readPlace, writePlace } from "./readingPlace";

describe("the kept reading place", () => {
  beforeEach(() => localStorage.clear());

  it("comes back for the document it was kept for", () => {
    writePlace("doc-a", { blockId: "b1", part: 0.4 });
    expect(readPlace("doc-a")).toEqual({ blockId: "b1", part: 0.4 });
    expect(readPlace("doc-b")).toBeNull();
  });

  it("is forgotten at the top of the document", () => {
    writePlace("doc-a", { blockId: "b1", part: 0.4 });
    writePlace("doc-a", null);
    expect(readPlace("doc-a")).toBeNull();
  });

  it("survives a damaged value", () => {
    localStorage.setItem(PLACE_KEY, "not json");
    expect(readPlace("doc-a")).toBeNull();
    writePlace("doc-a", { blockId: "b1", part: 2 });
    expect(readPlace("doc-a")).toEqual({ blockId: "b1", part: 1 });
  });

  it("drops the documents read longest ago past the limit", () => {
    for (let i = 0; i < PLACES_KEPT + 5; i++) {
      writePlace(`doc-${i}`, { blockId: "b", part: 0 }, i);
    }
    expect(readPlace("doc-0")).toBeNull();
    expect(readPlace("doc-4")).toBeNull();
    expect(readPlace("doc-5")).not.toBeNull();
    expect(readPlace(`doc-${PLACES_KEPT + 4}`)).not.toBeNull();
  });
});
