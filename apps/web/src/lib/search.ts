/** A plain list search: every word typed must appear somewhere in the item's text, any case. */
export function matchesWords(
  parts: ReadonlyArray<string | null | undefined>,
  query: string,
): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = parts.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}
