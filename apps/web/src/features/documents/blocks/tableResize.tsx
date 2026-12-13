import { BLOCK_LIMITS } from "@notes/schema";
import {
  type KeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { columnWidthsFor, resizeColumn, resizeRow } from "../model/tableSize";

/** How far an arrow key moves an edge. */
const KEY_STEP_PX = 16;
/** A press on an edge that moves less than this is a press on what is under it, not a drag. */
const TAP_SLOP_PX = 3;

/**
 * A press on an edge that did not drag: pass it to what lies under the edge (a cell's text or its
 * padding, a button), so the strip over a cell's border never swallows a click meant for the cell.
 */
function pressBeneath(handle: HTMLElement, x: number, y: number) {
  const overlay = handle.parentElement ?? handle;
  const visibility = overlay.style.visibility;
  overlay.style.visibility = "hidden";
  const under = document.elementFromPoint(x, y) as HTMLElement | null;
  overlay.style.visibility = visibility;
  if (!under) return;
  const editor = under.closest<HTMLElement>('[contenteditable="true"]');
  if (editor) {
    editor.focus();
    const range = document.caretRangeFromPoint?.(x, y);
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    return;
  }
  const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, view: window };
  under.dispatchEvent(new MouseEvent("mousedown", init));
  under.dispatchEvent(new MouseEvent("mouseup", init));
  under.dispatchEvent(new MouseEvent("click", init));
}

/** Where the column and row edges are, measured from the table, in the scroll box's coordinates. */
interface Geometry {
  top: number;
  left: number;
  width: number;
  height: number;
  /** Right edge of each column. */
  columns: number[];
  /** Bottom edge of each body row. */
  rows: number[];
}

/** A cell of each column in the first body row, without any column of row buttons after them. */
function firstRowCells(table: HTMLTableElement, columns: number): HTMLElement[] {
  const first = table.tBodies[0]?.rows[0];
  return first ? (Array.from(first.cells).slice(0, columns) as HTMLElement[]) : [];
}

function bodyRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.tBodies[0]?.rows ?? []);
}

export interface TableResize {
  scroller: RefObject<HTMLElement | null>;
  table: RefObject<HTMLTableElement | null>;
  /** One width per column while she has sized them (or is dragging), else null: size to text. */
  widths: number[] | null;
  /** The height of each body row, null where it is as tall as its text. */
  heights: readonly (number | null)[] | undefined;
  sized: boolean;
  /** Let the columns size to their text again. */
  fitColumns: () => void;
  /** The draggable edges, to render inside the scroll box (which must be positioned). */
  handles: ReactNode;
}

/**
 * Column and row edges to drag in a table (D2), shared by the table and comparison blocks. The
 * table's columns are the first `columns` cells of its first body row; its rows are its body rows.
 * The sizes are saved as `columnWidths` and `rowHeights` on the block.
 */
export function useTableResize({
  on,
  columns,
  rows,
  columnWidths,
  rowHeights,
  patch,
  endInset = 0,
}: {
  /** Show the edges (the document is in Edit mode). */
  on: boolean;
  columns: number;
  rows: number;
  columnWidths: readonly (number | null)[] | undefined;
  rowHeights: readonly (number | null)[] | undefined;
  patch: (content: Record<string, unknown>, label?: string) => void;
  /** Room after the last column (the table's column of row buttons) the row edges stop short of. */
  endInset?: number;
}): TableResize {
  // While an edge is dragged the table follows the pointer; the block keeps what was saved.
  const [draft, setDraft] = useState<{
    widths?: number[];
    heights?: (number | null)[] | undefined;
  } | null>(null);
  // The saved sizes arrived (or the edges went away): the draft has done its job.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change to the saved sizes ends the draft
  useEffect(() => setDraft(null), [columnWidths, rowHeights, on]);
  const widths: number[] | null = draft?.widths ?? columnWidthsFor(columnWidths, columns);
  const heights = draft && "heights" in draft ? draft.heights : rowHeights;

  const scroller = useRef<HTMLElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const measure = useCallback(() => {
    const box = scroller.current;
    const table = tableRef.current;
    if (!box || !table) return;
    const origin = box.getBoundingClientRect();
    // From the viewport to the box's padding edge (inside its border), where the handles sit.
    const x = (v: number) => v - origin.left - box.clientLeft + box.scrollLeft;
    const y = (v: number) => v - origin.top - box.clientTop + box.scrollTop;
    const t = table.getBoundingClientRect();
    const next: Geometry = {
      top: y(t.top),
      left: x(t.left),
      width: t.width,
      height: t.height,
      columns: firstRowCells(table, columns).map((cell) => x(cell.getBoundingClientRect().right)),
      rows: bodyRows(table).map((row) => y(row.getBoundingClientRect().bottom)),
    };
    setGeometry((g) => (g && JSON.stringify(g) === JSON.stringify(next) ? g : next));
  }, [columns]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever what is drawn changes
  useLayoutEffect(() => {
    if (!on) {
      setGeometry(null);
      return;
    }
    measure();
    const table = tableRef.current;
    if (!table || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(table);
    for (const row of bodyRows(table)) observer.observe(row);
    return () => observer.disconnect();
  }, [on, measure, rows, widths, heights, endInset]);

  /** Drag an edge: `onMove` gets how far the pointer has gone, `onDone` runs on release. */
  const drag = (
    event: ReactPointerEvent<HTMLElement>,
    axis: "x" | "y",
    onMove: (delta: number) => void,
    onDone: () => void,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const { clientX, clientY } = event;
    const start = axis === "x" ? clientX : clientY;
    let moved = false;
    handle.setPointerCapture?.(event.pointerId);
    const move = (e: PointerEvent) => {
      const delta = (axis === "x" ? e.clientX : e.clientY) - start;
      if (!moved && Math.abs(delta) < TAP_SLOP_PX) return;
      moved = true;
      onMove(delta);
    };
    const up = (e: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      if (moved) onDone();
      else if (e.type === "pointerup") pressBeneath(handle, clientX, clientY);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const measuredWidths = () =>
    tableRef.current
      ? firstRowCells(tableRef.current, columns).map((cell) => cell.getBoundingClientRect().width)
      : [];
  const measuredHeight = (r: number) =>
    tableRef.current ? (bodyRows(tableRef.current)[r]?.getBoundingClientRect().height ?? 0) : 0;

  const fitColumns = () => patch({ columnWidths: undefined }, "Fit columns to text");

  const startColumnDrag = (c: number) => (event: ReactPointerEvent<HTMLElement>) => {
    const measured = measuredWidths();
    let last: number[] | null = null;
    drag(
      event,
      "x",
      (delta) => {
        last = resizeColumn(measured, c, (measured[c] ?? 0) + delta);
        setDraft({ widths: last });
      },
      () => {
        if (last) patch({ columnWidths: last }, "Resize column");
      },
    );
  };
  const startRowDrag = (r: number) => (event: ReactPointerEvent<HTMLElement>) => {
    const from = measuredHeight(r);
    let last: (number | null)[] | undefined | null = null;
    drag(
      event,
      "y",
      (delta) => {
        last = resizeRow(rowHeights, rows, r, from + delta);
        setDraft({ heights: last });
      },
      () => {
        if (last !== null) patch({ rowHeights: last }, "Resize row");
      },
    );
  };
  const columnKeys = (c: number) => (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowRight" ? KEY_STEP_PX : event.key === "ArrowLeft" ? -KEY_STEP_PX : 0;
    if (!step) return;
    event.preventDefault();
    const measured = measuredWidths();
    patch({ columnWidths: resizeColumn(measured, c, (measured[c] ?? 0) + step) }, "Resize column");
  };
  const rowKeys = (r: number) => (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowDown" ? KEY_STEP_PX : event.key === "ArrowUp" ? -KEY_STEP_PX : 0;
    if (!step) return;
    event.preventDefault();
    patch({ rowHeights: resizeRow(rowHeights, rows, r, measuredHeight(r) + step) }, "Resize row");
  };

  const handles =
    on && geometry ? (
      // The edges to drag: over the table, out of its flow, so they move nothing. Clipped to the
      // table: the last column's and last row's strips reach past it, and unclipped they gave the box
      // a few pixels to scroll into with nothing there.
      <div
        className="pointer-events-none absolute overflow-hidden"
        style={{
          top: geometry.top,
          left: geometry.left,
          width: geometry.width,
          height: geometry.height,
        }}
      >
        {geometry.columns.map((right, c) => (
          // biome-ignore lint/a11y/useSemanticElements: a draggable splitter, not a rule
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
            key={`c${c}`}
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize column ${c + 1}`}
            aria-valuenow={Math.round(widths?.[c] ?? 0)}
            aria-valuemin={BLOCK_LIMITS.tableColumnMinPx}
            aria-valuemax={BLOCK_LIMITS.tableColumnMaxPx}
            tabIndex={0}
            title="Drag to resize the column. Double-click to fit the columns to their text."
            data-testid="column-resize"
            className="doc-resize-col pointer-events-auto absolute top-0 bottom-0"
            style={{ left: right - geometry.left }}
            onPointerDown={startColumnDrag(c)}
            onDoubleClick={fitColumns}
            onKeyDown={columnKeys(c)}
          />
        ))}
        {geometry.rows.map((bottom, r) => (
          // biome-ignore lint/a11y/useSemanticElements: a draggable splitter, not a rule
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
            key={`r${r}`}
            role="separator"
            aria-orientation="horizontal"
            aria-label={`Resize row ${r + 1}`}
            aria-valuenow={Math.round(heights?.[r] ?? 0)}
            aria-valuemin={BLOCK_LIMITS.tableRowMinPx}
            aria-valuemax={BLOCK_LIMITS.tableRowMaxPx}
            tabIndex={0}
            title="Drag to resize the row. Double-click to fit it to its text."
            data-testid="row-resize"
            className="doc-resize-row pointer-events-auto absolute left-0"
            style={{ top: bottom - geometry.top, right: endInset }}
            onPointerDown={startRowDrag(r)}
            onDoubleClick={() =>
              patch({ rowHeights: resizeRow(rowHeights, rows, r, null) }, "Fit row")
            }
            onKeyDown={rowKeys(r)}
          />
        ))}
      </div>
    ) : null;

  return {
    scroller,
    table: tableRef,
    widths,
    heights,
    sized: widths !== null,
    fitColumns,
    handles,
  };
}
