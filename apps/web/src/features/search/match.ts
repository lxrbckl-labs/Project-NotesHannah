/**
 * How every search field in the app reads what she typed, the way the server's search does:
 * words of letters and digits, case and accents ignored ("Épi" finds "epinephrine"), each word
 * matching the start of a word ("lopress" finds "Lopressor").
 */

/** Lower case, accents taken off: "Épinéphrine" gives "epinephrine". Lengths stay as they were for ordinary letters. */
export function foldText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

/** The words of a query, folded: "  Beta-blockers " gives ["beta", "blockers"]. */
export function queryWords(query: string): string[] {
  return (
    foldText(query)
      .match(/[\p{L}\p{N}]+/gu)
      ?.slice(0, 12) ?? []
  );
}

/** True when every word appears somewhere in the text (a filter over a short list in the page). */
export function containsWords(text: string, words: readonly string[]): boolean {
  const folded = foldText(text);
  return words.every((w) => folded.includes(w));
}

/** True when every word starts some word of the text (how the server's name search matches). */
export function startsWords(text: string, words: readonly string[]): boolean {
  const have = queryWords(text);
  return words.every((w) => have.some((h) => h.startsWith(w)));
}

/** The text cut into pieces, the words that start with a query word marked: for showing why a row matched. */
export function markWords(
  text: string,
  words: readonly string[],
): Array<{ text: string; hit: boolean }> {
  if (words.length === 0) return [{ text, hit: false }];
  const out: Array<{ text: string; hit: boolean }> = [];
  let at = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)) {
    const folded = foldText(m[0]);
    if (!words.some((w) => folded.startsWith(w))) continue;
    const start = m.index ?? 0;
    if (start > at) out.push({ text: text.slice(at, start), hit: false });
    out.push({ text: m[0], hit: true });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
