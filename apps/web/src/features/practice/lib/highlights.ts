/**
 * Highlights she makes on a question while answering it, like the highlighter in exam software.
 *
 * A highlight is kept as character offsets inside a named stretch of text (a "region"): the prompt, one
 * option, one matching item, the case story. Offsets count the characters of the region's text nodes in
 * order, so the numbers chips a calculation draws inside its prompt do not throw them off. They are kept
 * in this browser only, per session and question, and dropped when the session is finished.
 *
 * This file is the part without React: the arithmetic of spans, the saved copy, and turning a selection
 * into offsets and offsets back into ranges. ui/Highlights.tsx draws them.
 */

/** Characters [start, end) of a region's text. */
export type Span = readonly [number, number];

/** One question's highlights: region key to its spans, sorted and never overlapping. */
export type QuestionMarks = Record<string, Span[]>;

/** A session's highlights: question key to its marks. */
export type SessionMarks = Record<string, QuestionMarks>;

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

/** True when every character of `span` is already highlighted. */
export function isCovered(spans: readonly Span[], span: Span): boolean {
  if (span[1] <= span[0]) return false;
  return spans.some((s) => s[0] <= span[0] && s[1] >= span[1]);
}

/** How many highlights a question has. */
export function countMarks(marks: QuestionMarks | undefined): number {
  if (!marks) return 0;
  return Object.values(marks).reduce((n, spans) => n + spans.length, 0);
}

// ---- The saved copy -----------------------------------------------------------------------------

const PREFIX = "pr-highlights:";
/** Sessions left open longer than this lose their highlights (a session can be resumed days later). */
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
      for (const [region, spans] of Object.entries(marks as Record<string, unknown>)) {
        if (!Array.isArray(spans)) continue;
        const good = spans.filter(isSpan);
        if (good.length) clean[region] = good;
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
    // Storage full or switched off: the highlights still show until the page is reloaded.
  }
}

/** Forgets a session's highlights (the session is finished). */
export function dropMarks(store: Store, sessionId: string) {
  try {
    store.removeItem(PREFIX + sessionId);
  } catch {
    // Nothing to do.
  }
}

/** Drops old sessions' highlights: older than KEEP_MS, and beyond the newest KEEP_SESSIONS. */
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
 * a case keeps its own highlights.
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
export function selectionSpans(root: Element, range: Range): { key: string; span: Span }[] {
  const out: { key: string; span: Span }[] = [];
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
