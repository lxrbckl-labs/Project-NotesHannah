/**
 * The reader's two view settings (the "View" button in the document bar), kept in this browser:
 * - Tables: how roomy table cells are. Comfortable is the original look; Compact (the default) and
 *   Dense fit more columns on the page.
 * - Page: how wide the page is. Normal is the reading width; Wide uses the whole content area; Full
 *   screen also hides the app around the document. Full screen is never remembered: a reload comes
 *   back to Normal or Wide, whichever she chose last.
 * Each setting is a data attribute on <html> and documents.css does the work.
 */

export type TableDensity = "comfortable" | "compact" | "dense";
export type PageWidth = "normal" | "wide";
/** What the Page choice shows: the remembered width, or full screen on top of it. */
export type PageChoice = PageWidth | "full";

export const TABLE_DENSITIES: readonly TableDensity[] = ["comfortable", "compact", "dense"];
export const DEFAULT_DENSITY: TableDensity = "compact";
export const DEFAULT_WIDTH: PageWidth = "normal";

export const DENSITY_LABEL: Record<TableDensity, string> = {
  comfortable: "Comfortable",
  compact: "Compact",
  dense: "Dense",
};
export const PAGE_LABEL: Record<PageChoice, string> = {
  normal: "Normal",
  wide: "Wide",
  full: "Full screen",
};

/** Where each choice is kept (lib/storage's keys are named the same way). */
export const DENSITY_KEY = "notes-doc-tables";
export const WIDTH_KEY = "notes-doc-width";
/** Flush page: the sheet without its margin, rounded corners and frame. The default; "off" is Padded page. */
export const FLUSH_KEY = "notes-doc-flush";

export function parseDensity(value: string | null | undefined): TableDensity {
  return TABLE_DENSITIES.includes(value as TableDensity)
    ? (value as TableDensity)
    : DEFAULT_DENSITY;
}

/** Only "normal" and "wide" are ever kept; anything else (a stored "full" included) is Normal. */
export function parseWidth(value: string | null | undefined): PageWidth {
  return value === "wide" ? "wide" : DEFAULT_WIDTH;
}

/** The Page choice on show. On a phone the page is already the full width, so Wide reads as Normal. */
export function pageChoice(width: PageWidth, full: boolean, phone: boolean): PageChoice {
  if (full) return "full";
  return phone ? "normal" : width;
}

/** The Page choices offered: no Wide on a phone. */
export function pageChoices(phone: boolean): readonly PageChoice[] {
  return phone ? ["normal", "full"] : ["normal", "wide", "full"];
}

/** The value of `data-doc-tables` on <html>; none for the original look. */
export function densityAttribute(density: TableDensity): string | undefined {
  return density === "comfortable" ? undefined : density;
}

/** The value of `data-doc-page` on <html>; none for Normal. */
export function pageAttribute(choice: PageChoice): string | undefined {
  return choice === "normal" ? undefined : choice;
}

export function readChoice(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeChoice(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore: private mode or blocked storage
  }
}
