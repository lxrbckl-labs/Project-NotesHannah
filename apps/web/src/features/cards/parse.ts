import type { NewCard } from "./types";

/** What separates a term from its definition on a pasted line, most telling first. */
const SEPARATORS: ReadonlyArray<{ name: string; find: RegExp }> = [
  { name: "tab", find: /\t+/ },
  { name: "dash", find: /\s+[-–—]\s+/ },
  { name: "colon", find: /\s*:\s+/ },
  { name: "semicolon", find: /\s*;\s*/ },
  { name: "equals", find: /\s*=\s*/ },
];

export interface ParsedList {
  cards: NewCard[];
  /** Lines that had no separator, or nothing on one side: shown so she can fix them. */
  skipped: string[];
}

/**
 * Turn pasted text into cards: one card per line, the term and its definition separated by a tab
 * (what Quizlet, Excel and Sheets export), a dash, a colon, a semicolon or an equals sign. Only
 * the first separator on a line splits it, so a definition may contain more of them.
 */
export function parseCards(text: string): ParsedList {
  const cards: NewCard[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    // A leading bullet or number is list dressing, not part of the term.
    const line = raw.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim();
    if (!line) continue;
    const hit = SEPARATORS.map((s) => s.find.exec(line)).find((m) => m && m.index > 0);
    const front = hit ? line.slice(0, hit.index).trim() : "";
    const back = hit ? line.slice(hit.index + hit[0].length).trim() : "";
    if (front && back) cards.push({ front: front.slice(0, 2000), back: back.slice(0, 2000) });
    else skipped.push(line);
  }
  return { cards, skipped };
}
