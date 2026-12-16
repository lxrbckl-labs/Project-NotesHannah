import { normalizeRichText } from "./rich-text.js";

/**
 * Blocks saved before their titles and labels became rich text hold those fields as plain strings.
 * Stored blocks are read back as they were written, so every read passes through here: a string in
 * one of those fields becomes one text run, and everything else is returned untouched.
 */
const text = (value: unknown): unknown =>
  typeof value === "string" ? normalizeRichText(value) : value;

type Loose = { type?: unknown; content?: unknown };

export function upgradeStoredBlock<T>(block: T): T {
  const b = block as Loose;
  const c = b?.content as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== "object") return block;
  let next: Record<string, unknown> | undefined;
  const set = (key: string, value: unknown) => {
    if (value === c[key]) return;
    next ??= { ...c };
    next[key] = value;
  };
  const field = (key: string) => {
    if (typeof c[key] === "string") set(key, text(c[key]));
  };
  switch (b.type) {
    case "quote":
      field("attribution");
      break;
    case "table":
      field("caption");
      break;
    case "callout":
      field("title");
      break;
    case "comparison_table": {
      field("title");
      if (Array.isArray(c.attributes) && c.attributes.some((a) => typeof a === "string")) {
        set("attributes", c.attributes.map(text));
      }
      if (
        Array.isArray(c.rows) &&
        c.rows.some((r) => r && typeof (r as { subject?: unknown }).subject === "string")
      ) {
        set(
          "rows",
          c.rows.map((r) =>
            r && typeof r === "object"
              ? { ...r, subject: text((r as { subject?: unknown }).subject) }
              : r,
          ),
        );
      }
      break;
    }
    case "mnemonic": {
      field("device");
      field("topic");
      if (
        Array.isArray(c.parts) &&
        c.parts.some((p) => p && typeof (p as { key?: unknown }).key === "string")
      ) {
        set(
          "parts",
          c.parts.map((p) =>
            p && typeof p === "object" ? { ...p, key: text((p as { key?: unknown }).key) } : p,
          ),
        );
      }
      break;
    }
  }
  return next ? ({ ...(block as object), content: next } as T) : block;
}
