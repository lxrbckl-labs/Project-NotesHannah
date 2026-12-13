import { BLOCK_LIMITS } from "@notes/schema";

/**
 * Column widths and row heights of a table block (D2), set by dragging an edge in Edit mode.
 * Pure helpers: the renderer and the edits that add or remove rows and columns keep the lists in
 * step with the grid.
 */

/** The width a column gets when the table has widths but this column has none. */
export const DEFAULT_COLUMN_PX = 160;

const clampColumn = (px: number) =>
  Math.round(Math.min(BLOCK_LIMITS.tableColumnMaxPx, Math.max(BLOCK_LIMITS.tableColumnMinPx, px)));
const clampRow = (px: number) =>
  Math.round(Math.min(BLOCK_LIMITS.tableRowMaxPx, Math.max(BLOCK_LIMITS.tableRowMinPx, px)));

/** One width per column (the default where none is set), or null when the table sizes to its text. */
export function columnWidthsFor(
  widths: readonly (number | null)[] | undefined,
  columns: number,
): number[] | null {
  if (!widths || widths.length === 0 || widths.every((w) => w == null)) return null;
  return Array.from({ length: columns }, (_, c) => widths[c] ?? DEFAULT_COLUMN_PX);
}

/** Every column at the width it has on screen, with column `c` at `px`. */
export function resizeColumn(measured: readonly number[], c: number, px: number): number[] {
  return measured.map((w, i) => clampColumn(i === c ? px : w));
}

/** Row `r` at `px` tall (at least its text, which the table enforces); the others as they were. */
export function resizeRow(
  heights: readonly (number | null)[] | undefined,
  rows: number,
  r: number,
  px: number | null,
): (number | null)[] | undefined {
  const next = Array.from({ length: rows }, (_, i) =>
    i === r ? (px == null ? null : clampRow(px)) : (heights?.[i] ?? null),
  );
  return trimNulls(next);
}

/** The list without trailing nulls; undefined when nothing is left. */
function trimNulls(list: (number | null)[]): (number | null)[] | undefined {
  let end = list.length;
  while (end > 0 && list[end - 1] == null) end--;
  return end === 0 ? undefined : list.slice(0, end);
}

/** After a column is added at the end. */
export function addColumnWidth(widths: readonly (number | null)[] | undefined, columns: number) {
  const full = columnWidthsFor(widths, columns);
  return full ? [...full, DEFAULT_COLUMN_PX] : undefined;
}

/** After column `c` is removed. */
export function removeColumnWidth(widths: readonly (number | null)[] | undefined, c: number) {
  if (!widths) return undefined;
  const next = widths.filter((_, i) => i !== c);
  return next.some((w) => w != null) ? next : undefined;
}

/** After row `r` is removed. */
export function removeRowHeight(heights: readonly (number | null)[] | undefined, r: number) {
  if (!heights) return undefined;
  return trimNulls(heights.filter((_, i) => i !== r));
}
