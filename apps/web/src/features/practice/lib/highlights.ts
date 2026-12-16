import { COLOR_TOKENS, type ColorToken } from "@notes/schema";

/**
 * Marks she makes on a question while answering it, like the highlighter in exam software: highlights
 * in the study guide's colours, bold, underline, and strikethrough (to cross out options she has ruled
 * out).
 *
 * A mark is kept as character offsets inside a named stretch of text (a "region"): the prompt, one
 * option, one matching item, the case story. Offsets count the characters of the region's text nodes in
 * order, so the numbers chips a calculation draws inside its prompt do not throw them off. They are kept
 * in this browser only, per session and question, and dropped when the session is finished.
 *
 * This file is the part without React: the arithmetic of spans and marks, the saved copy, and turning a
 * selection into offsets and offsets back into ranges. ui/Highlights.tsx draws them.
 */

/** Characters [start, end) of a region's text. */
export type Span = readonly [number, number];

/**
 * The kinds of mark. Italic is left out on purpose: the marks are painted with the CSS Custom Highlight
 * API, which cannot change a font's style (nor its weight: bold is drawn as a thin outline round the
 * letters, see practice.css).
 */
export type MarkKind = "highlight" | "bold" | "underline" | "strike";

/**
 * One layer of marks in a region: "bold", "underline", "strike", or "highlight:<colour>". Spans in a
 * layer are sorted and never overlap; different layers may overlap freely (bold over a highlight).
 */
export type Layer = "bold" | "underline" | "strike" | `highlight:${ColorToken}`;

/** A region's marks, by layer. */
export type RegionMarks = Partial<Record<Layer, Span[]>>;

/** One question's marks: region key to its layers. */
export type QuestionMarks = Record<string, RegionMarks>;

/** A session's marks: question key to its marks. */
export type SessionMarks = Record<string, QuestionMarks>;

/** The part of a selection inside one region. */
export type Piece = { key: string; span: Span };

/** The study guide's highlighter colours (the same tokens and order as its picker). */
export const HIGHLIGHT_COLORS: readonly ColorToken[] = COLOR_TOKENS;
export const DEFAULT_HIGHLIGHT: ColorToken = "yellow";

function isColor(v: string): v is ColorToken {
  return (COLOR_TOKENS as readonly string[]).includes(v);
}

export function isLayer(v: string): v is Layer {
  if (v === "bold" || v === "underline" || v === "strike") return true;
  return v.startsWith("highlight:") && isColor(v.slice("highlight:".length));
}

/** The highlight colour of a layer, or null for the other kinds. */
export function colorOf(layer: Layer): ColorToken | null {
  return layer.startsWith("highlight:") ? (layer.slice("highlight:".length) as ColorToken) : null;
}

// ---- Spans --------------------------------------------------------------------------------------

/** The spans with `add` painted over them: touching and overlapping spans join into one. */
export function addSpan(spans: readonly Span[], add: Span): Span[] {
  if (add[1] <= add[0]) return [...spans];
  let [start, end] = add;
  const out: Span[] = [];
  for (const s of spans) {
    if (s[1] < start || s[0] > end) out.push(s);
    else {
      start = Math.min(start, s[0]);
      end = Math.max(end, s[1]);
    }
  }
  out.push([start, end]);
  return out.sort((a, b) => a[0] - b[0]);
}

/** The spans with `cut` rubbed out of them; a span cut in the middle becomes two. */
export function removeSpan(spans: readonly Span[], cut: Span): Span[] {
  if (cut[1] <= cut[0]) return [...spans];
  const out: Span[] = [];
  for (const s of spans) {
    if (s[1] <= cut[0] || s[0] >= cut[1]) {
      out.push(s);
      continue;
    }
    if (s[0] < cut[0]) out.push([s[0], cut[0]]);
    if (s[1] > cut[1]) out.push([cut[1], s[1]]);
  }
  return out;
}

/** True when every character of `span` is already in the list. */
export function isCovered(spans: readonly Span[], span: Span): boolean {
  if (span[1] <= span[0]) return false;
  return spans.some((s) => s[0] <= span[0] && s[1] >= span[1]);
}

/** The characters in both lists: where two layers overlap. */
export function intersectSpans(a: readonly Span[], b: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x[0], y[0]);
      const end = Math.min(x[1], y[1]);
      if (end > start) out.push([start, end]);
    }
  }
  return out.sort((p, q) => p[0] - q[0]);
}

// ---- Marks --------------------------------------------------------------------------------------

/** How many marks a question has. */
export function countMarks(marks: QuestionMarks | undefined): number {
  let n = 0;
  for (const region of Object.values(marks ?? {})) {
    for (const spans of Object.values(region)) n += spans?.length ?? 0;
  }
  return n;
}

/** A copy of `marks` with `change` made in each piece's region; empty layers and regions are dropped. */
function edit(
  marks: QuestionMarks | undefined,
  pieces: readonly Piece[],
  change: (region: RegionMarks, span: Span) => void,
): QuestionMarks {
  const out: QuestionMarks = { ...(marks ?? {}) };
  for (const { key, span } of pieces) {
    const region: RegionMarks = { ...(out[key] ?? {}) };
    change(region, span);
    for (const layer of Object.keys(region) as Layer[]) {
      if (!region[layer]?.length) delete region[layer];
    }
    if (Object.keys(region).length) out[key] = region;
    else delete out[key];
  }
  return out;
}

function layersOfKind(region: RegionMarks, kind: MarkKind | "all"): Layer[] {
  return (Object.keys(region) as Layer[]).filter((l) =>
    kind === "all" ? true : kind === "highlight" ? l.startsWith("highlight:") : l === kind,
  );
}

/**
 * Puts a mark over the pieces. Marks of one kind join up. A highlight in a new colour replaces the
 * colour under it: one colour per letter, as in a study guide.
 */
export function addMark(
  marks: QuestionMarks | undefined,
  pieces: readonly Piece[],
  kind: MarkKind,
  color: ColorToken = DEFAULT_HIGHLIGHT,
): QuestionMarks {
  return edit(marks, pieces, (region, span) => {
    if (kind === "highlight") {
      for (const l of layersOfKind(region, "highlight"))
        region[l] = removeSpan(region[l] ?? [], span);
    }
    const layer: Layer = kind === "highlight" ? `highlight:${color}` : kind;
    region[layer] = addSpan(region[layer] ?? [], span);
  });
}

/** Takes one kind of mark off the pieces (every colour, for a highlight), or every mark with "all". */
export function removeMark(
  marks: QuestionMarks | undefined,
  pieces: readonly Piece[],
  kind: MarkKind | "all",
): QuestionMarks {
  return edit(marks, pieces, (region, span) => {
    for (const l of layersOfKind(region, kind)) region[l] = removeSpan(region[l] ?? [], span);
  });
}

/** What the whole selection already carries: how the bubble shows its buttons pressed. */
export interface MarkState {
  bold: boolean;
  underline: boolean;
  strike: boolean;
  /** The highlight colour, when every piece is highlighted in that one colour. */
  highlight: ColorToken | null;
  /** Some mark touches the selection, so "Remove marks" has something to do. */
  any: boolean;
}

export function markState(marks: QuestionMarks | undefined, pieces: readonly Piece[]): MarkState {
  const covered = (layer: Layer) =>
    pieces.length > 0 &&
    pieces.every(({ key, span }) => isCovered(marks?.[key]?.[layer] ?? [], span));
  const any = pieces.some(({ key, span }) =>
    Object.values(marks?.[key] ?? {}).some((spans) =>
      (spans ?? []).some((s) => s[0] < span[1] && s[1] > span[0]),
    ),
  );
  return {
    bold: covered("bold"),
    underline: covered("underline"),
    strike: covered("strike"),
    highlight: HIGHLIGHT_COLORS.find((c) => covered(`highlight:${c}`)) ?? null,
    any,
  };
}

// ---- The saved copy -----------------------------------------------------------------------------

const PREFIX = "pr-highlights:";
/** Sessions left open longer than this lose their marks (a session can be resumed days later). */
export const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
/** And no more than this many sessions are kept, newest first. */
export const KEEP_SESSIONS = 12;

interface Saved {
  at: number;
  questions: SessionMarks;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function isSpan(v: unknown): v is Span {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    Number.isInteger(v[0]) &&
    Number.isInteger(v[1]) &&
    (v[0] as number) >= 0 &&
    (v[1] as number) > (v[0] as number)
  );
}

/** Reads what was saved, dropping anything that is not the shape written by `saveMarks`. */
function read(store: Store, sessionId: string): Saved | null {
  try {
    const raw: unknown = JSON.parse(store.getItem(PREFIX + sessionId) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const r = raw as { at?: unknown; questions?: unknown };
    if (typeof r.at !== "number" || !r.questions || typeof r.questions !== "object") return null;
    const questions: SessionMarks = {};
    for (const [q, marks] of Object.entries(r.questions as Record<string, unknown>)) {
      if (!marks || typeof marks !== "object") continue;
      const clean: QuestionMarks = {};
      for (const [region, value] of Object.entries(marks as Record<string, unknown>)) {
        // The first version kept a bare list of spans per region: those were yellow highlights.
        const layers: Record<string, unknown> = Array.isArray(value)
          ? { [`highlight:${DEFAULT_HIGHLIGHT}`]: value }
          : value && typeof value === "object"
            ? (value as Record<string, unknown>)
            : {};
        const good: RegionMarks = {};
        for (const [layer, spans] of Object.entries(layers)) {
          if (!isLayer(layer) || !Array.isArray(spans)) continue;
          const ok = spans.filter(isSpan);
          if (ok.length) good[layer] = ok;
        }
        if (Object.keys(good).length) clean[region] = good;
      }
      if (Object.keys(clean).length) questions[q] = clean;
    }
    return { at: r.at, questions };
  } catch {
    return null;
  }
}

export function loadMarks(store: Store, sessionId: string): SessionMarks {
  return read(store, sessionId)?.questions ?? {};
}

export function saveMarks(store: Store, sessionId: string, questions: SessionMarks, now: number) {
  try {
    if (Object.values(questions).every((m) => countMarks(m) === 0)) {
      store.removeItem(PREFIX + sessionId);
      return;
    }
    store.setItem(PREFIX + sessionId, JSON.stringify({ at: now, questions } satisfies Saved));
  } catch {
    // Storage full or switched off: the marks still show until the page is reloaded.
  }
}

/** Forgets a session's marks (the session is finished). */
export function dropMarks(store: Store, sessionId: string) {
  try {
    store.removeItem(PREFIX + sessionId);
  } catch {
    // Nothing to do.
  }
}

/** Drops old sessions' marks: older than KEEP_MS, and beyond the newest KEEP_SESSIONS. */
export function pruneMarks(store: Store, now: number) {
  try {
    const saved: { id: string; at: number }[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const id = k.slice(PREFIX.length);
      saved.push({ id, at: read(store, id)?.at ?? 0 });
    }
    saved.sort((a, b) => b.at - a.at);
    saved.forEach((s, i) => {
      if (i >= KEEP_SESSIONS || now - s.at > KEEP_MS) store.removeItem(PREFIX + s.id);
    });
  } catch {
    // Nothing to do.
  }
}

// ---- The page -----------------------------------------------------------------------------------

/** The attribute that names a region, and the one that names a part of a case around regions. */
export const REGION_ATTR = "data-hl";
export const SCOPE_ATTR = "data-hl-scope";

/**
 * A region's key: its name, after the names of the scopes around it ("part2/option:1"), so each part of
 * a case keeps its own marks.
 */
export function regionKey(el: Element, root?: Element): string {
  const names = [el.getAttribute(REGION_ATTR) ?? ""];
  let at = el.parentElement?.closest(`[${SCOPE_ATTR}]`) ?? null;
  while (at && (!root || root.contains(at))) {
    names.unshift(at.getAttribute(SCOPE_ATTR) ?? "");
    at = at.parentElement?.closest(`[${SCOPE_ATTR}]`) ?? null;
  }
  return names.join("/");
}

/** The regions on show under `root`, by key. */
export function regionsIn(root: Element): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const el of root.querySelectorAll(`[${REGION_ATTR}]`)) out.set(regionKey(el, root), el);
  return out;
}

/** The character offset of a boundary point (node, offset) inside a region it lies in. */
export function offsetIn(region: Element, node: Node, offset: number): number {
  const r = region.ownerDocument.createRange();
  r.setStart(region, 0);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** The part of `range` that falls inside each region, as offsets. Stretches of only spaces are left out. */
export function selectionSpans(root: Element, range: Range): Piece[] {
  const out: Piece[] = [];
  for (const [key, region] of regionsIn(root)) {
    if (!range.intersectsNode(region)) continue;
    const whole = region.ownerDocument.createRange();
    whole.selectNodeContents(region);
    const text = whole.toString();
    const start =
      range.compareBoundaryPoints(Range.START_TO_START, whole) <= 0
        ? 0
        : offsetIn(region, range.startContainer, range.startOffset);
    const end =
      range.compareBoundaryPoints(Range.END_TO_END, whole) >= 0
        ? text.length
        : offsetIn(region, range.endContainer, range.endOffset);
    // Trim spaces at either end, so a double-click or a sloppy drag does not paint the gaps.
    let s = start;
    let e = end;
    while (s < e && /\s/.test(text[s] as string)) s++;
    while (e > s && /\s/.test(text[e - 1] as string)) e--;
    if (e > s) out.push({ key, span: [s, e] });
  }
  return out;
}

/** A range over characters [start, end) of a region, or null when the text is now shorter. */
export function rangeFor(region: Element, span: Span): Range | null {
  const doc = region.ownerDocument;
  const walker = doc.createTreeWalker(region, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let startNode: Text | null = null;
  let startAt = 0;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const len = n.data.length;
    // The start goes in the node that holds its first character, never at the very end of the one before.
    if (!startNode && span[0] < pos + len) {
      startNode = n;
      startAt = span[0] - pos;
    }
    if (startNode && span[1] <= pos + len) {
      const r = doc.createRange();
      r.setStart(startNode, startAt);
      r.setEnd(n, span[1] - pos);
      return r;
    }
    pos += len;
  }
  return null;
}
