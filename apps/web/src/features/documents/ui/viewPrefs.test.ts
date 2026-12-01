import { describe, expect, test } from "vitest";
import {
  DENSITY_KEY,
  densityAttribute,
  pageAttribute,
  pageChoice,
  pageChoices,
  parseDensity,
  parseWidth,
  readChoice,
  WIDTH_KEY,
  writeChoice,
} from "./viewPrefs";

describe("the reader's view settings", () => {
  test("table density defaults to Compact and reads only known values", () => {
    expect(parseDensity(null)).toBe("compact");
    expect(parseDensity("nonsense")).toBe("compact");
    expect(parseDensity("comfortable")).toBe("comfortable");
    expect(parseDensity("dense")).toBe("dense");
  });

  test("the page width is Normal or Wide; full screen is never read back", () => {
    expect(parseWidth(null)).toBe("normal");
    expect(parseWidth("wide")).toBe("wide");
    expect(parseWidth("full")).toBe("normal");
  });

  test("full screen sits over the remembered width; a phone has no Wide", () => {
    expect(pageChoice("wide", false, false)).toBe("wide");
    expect(pageChoice("wide", true, false)).toBe("full");
    expect(pageChoice("wide", false, true)).toBe("normal");
    expect(pageChoice("normal", true, true)).toBe("full");
    expect(pageChoices(false)).toEqual(["normal", "wide", "full"]);
    expect(pageChoices(true)).toEqual(["normal", "full"]);
  });

  test("the original look puts no attribute on the page", () => {
    expect(densityAttribute("comfortable")).toBeUndefined();
    expect(densityAttribute("dense")).toBe("dense");
    expect(pageAttribute("normal")).toBeUndefined();
    expect(pageAttribute("wide")).toBe("wide");
    expect(pageAttribute("full")).toBe("full");
  });

  test("choices are kept in this browser", () => {
    writeChoice(DENSITY_KEY, "dense");
    writeChoice(WIDTH_KEY, "wide");
    expect(parseDensity(readChoice(DENSITY_KEY))).toBe("dense");
    expect(parseWidth(readChoice(WIDTH_KEY))).toBe("wide");
    localStorage.clear();
  });
});
